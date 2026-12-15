package com.ga.store.service;

import com.ga.store.config.StripeProperties;
import com.ga.store.enums.OrderStatus;
import com.ga.store.enums.PaymentMethod;
import com.ga.store.enums.PaymentStatus;
import com.ga.store.exception.InformationExistsException;
import com.ga.store.exception.InformationNotFoundException;
import com.ga.store.exception.PaymentProviderException;
import com.ga.store.model.Order;
import com.ga.store.model.Payment;
import com.ga.store.model.User;
import com.ga.store.repository.OrderRepository;
import com.ga.store.repository.PaymentRepository;
import com.stripe.model.checkout.Session;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class StripePaymentServiceTest {
    @Mock StripeGateway gateway;
    @Mock OrderRepository orders;
    @Mock PaymentRepository payments;
    @Mock UserService users;
    private StripeProperties properties;
    private StripePaymentService service;
    private Order order;
    private User user;
    private Payment payment;

    @BeforeEach void setUp() {
        properties = new StripeProperties();
        properties.setSecretKey("sk_test_fixture");
        properties.setWebhookSecret("whsec_fixture");
        service = new StripePaymentService(gateway, properties, orders, payments, users);
        user = mock(User.class);
        order = mock(Order.class);
        payment = new Payment(order, user, new BigDecimal("2.50"), PaymentMethod.STRIPE);
        payment.setStripeSessionId("cs_test_order");
        payment.setStripeAmountMinor(663L);
        payment.setStripeCurrency("usd");
    }

    private void owned() {
        when(users.getUserByEmail("sara@example.com")).thenReturn(user);
        when(user.getId()).thenReturn(1L);
        lenient().when(order.getId()).thenReturn(42L);
        when(order.getUser()).thenReturn(user);
        when(orders.findByIdForUpdate(42L)).thenReturn(Optional.of(order));
    }
    private Session session(String status, String paymentStatus) {
        Session session = new Session();
        session.setId("cs_test_order"); session.setStatus(status); session.setPaymentStatus(paymentStatus);
        session.setAmountTotal(663L); session.setCurrency("usd"); session.setLivemode(false);
        session.setClientReferenceId("42"); session.setMetadata(Map.of("orderId", "42"));
        session.setPaymentIntent("pi_test_order");
        return session;
    }

    @Test void convertsBhdToUsdMinorUnitsWithExplicitHalfUpRounding() {
        assertEquals(663L, StripePaymentService.testAmountMinor(new BigDecimal("2.50"), new BigDecimal("2.65")));
        assertEquals(1325L, StripePaymentService.testAmountMinor(new BigDecimal("5"), new BigDecimal("2.65")));
        assertThrows(IllegalArgumentException.class, () -> StripePaymentService.testAmountMinor(new BigDecimal("0.01"), BigDecimal.ONE));
    }

    @Test void rejectsUnconfiguredOrLiveKeys() {
        properties.setSecretKey("sk_live_not_allowed");
        assertFalse(properties.isEnabled());
        assertThrows(PaymentProviderException.class, () -> service.createCheckout("sara@example.com", 42L));
        verifyNoInteractions(gateway, orders, payments, users);
    }

    @Test void createsCheckoutUsingServerOrderTotal() {
        owned(); when(order.getStatus()).thenReturn(OrderStatus.PENDING);
        when(order.getTotalAmount()).thenReturn(new BigDecimal("2.50"));
        when(payments.findByOrder(order)).thenReturn(Optional.empty());
        when(payments.save(any())).thenAnswer(call -> call.getArgument(0));
        Session session = session("open", "unpaid"); session.setUrl("https://checkout.stripe.com/c/pay/cs_test_order");
        when(gateway.createSession(42L, "sara@example.com", 663L, "sedar-checkout-42-null-0")).thenReturn(session);
        var response = service.createCheckout("sara@example.com", 42L);
        assertEquals(new BigDecimal("6.63"), response.amount());
        assertEquals("usd", response.currency());
        assertEquals(session.getUrl(), response.url());
        verify(gateway).createSession(42L, "sara@example.com", 663L, "sedar-checkout-42-null-0");
    }

    @Test void resumesOpenSessionWithoutCreatingAnotherCharge() {
        owned(); when(order.getStatus()).thenReturn(OrderStatus.PENDING);
        when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        Session session = session("open", "unpaid"); session.setUrl("https://checkout.stripe.com/c/pay/cs_test_order");
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session);
        assertEquals(session.getUrl(), service.createCheckout("sara@example.com",42L).url());
        verify(gateway, never()).createSession(anyLong(), anyString(), anyLong(), anyString());
    }

    @Test void retriesExpiredSessionWithANewIdempotencyAttemptAndOriginalQuote() {
        owned(); when(order.getStatus()).thenReturn(OrderStatus.PENDING);
        when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session("expired", "unpaid"));
        properties.setTestUsdPerBhd(new BigDecimal("99"));
        Session replacement = session("open", "unpaid"); replacement.setId("cs_test_new");
        when(gateway.createSession(42L,"sara@example.com",663L,"sedar-checkout-42-null-1")).thenReturn(replacement);
        service.createCheckout("sara@example.com",42L);
        assertEquals(1, payment.getStripeAttempt());
        assertEquals("cs_test_new", payment.getStripeSessionId());
        assertEquals(663L, payment.getStripeAmountMinor());
    }

    @Test void rejectsAnotherCustomersOrderBeforeAnyStripeRequest() {
        when(users.getUserByEmail("sara@example.com")).thenReturn(user);
        when(user.getId()).thenReturn(1L);
        User other = mock(User.class); when(other.getId()).thenReturn(2L);
        when(order.getUser()).thenReturn(other);
        when(orders.findByIdForUpdate(42L)).thenReturn(Optional.of(order));
        assertThrows(InformationNotFoundException.class, () -> service.createCheckout("sara@example.com",42L));
        verifyNoInteractions(gateway, payments);
    }

    @Test void unpaidStripeSessionCannotBeMarkedPaidByReturnUrl() {
        owned(); when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session("open","unpaid"));
        service.refreshPayment("sara@example.com",42L);
        assertEquals(PaymentStatus.PENDING,payment.getStatus());
        verify(payments,never()).save(any());
    }

    @Test void verifiesPaidAmountAndCurrencyAndReconcilesOnlyOnce() {
        owned(); when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session("complete","paid"));
        service.refreshPayment("sara@example.com",42L);
        service.refreshPayment("sara@example.com",42L);
        assertEquals(PaymentStatus.PAID,payment.getStatus());
        verify(payments,times(1)).save(payment);
    }

    @Test void rejectsMismatchedAmountEvenWhenStripeSaysPaid() {
        owned(); when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        Session wrong = session("complete","paid"); wrong.setAmountTotal(1L);
        when(gateway.retrieveSession("cs_test_order")).thenReturn(wrong);
        assertThrows(InformationExistsException.class, () -> service.refreshPayment("sara@example.com",42L));
        assertEquals(PaymentStatus.PENDING,payment.getStatus());
    }

    @Test void rejectsMismatchedOrderAndLiveSessions() {
        owned(); when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        Session wrong = session("complete","paid"); wrong.setMetadata(Map.of("orderId","99"));
        when(gateway.retrieveSession("cs_test_order")).thenReturn(wrong);
        assertThrows(InformationExistsException.class, () -> service.refreshPayment("sara@example.com",42L));
        wrong.setMetadata(Map.of("orderId","42")); wrong.setLivemode(true);
        assertThrows(InformationExistsException.class, () -> service.refreshPayment("sara@example.com",42L));
        verify(payments,never()).save(any());
    }

    @Test void cancellationExpiresAnOpenCheckoutBeforeMarkingCancelled() {
        when(order.getId()).thenReturn(42L);
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session("open","unpaid"));
        service.cancel(payment);
        verify(gateway).expireSession("cs_test_order");
        assertEquals(PaymentStatus.CANCELLED,payment.getStatus());
    }

    @Test void cancellationRefundsAPaidStripePaymentAndIsIdempotent() {
        when(order.getId()).thenReturn(42L);
        Session session = session("complete","paid");
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session);
        service.cancel(payment); service.cancel(payment);
        verify(gateway,times(1)).refund(session);
        assertEquals(PaymentStatus.REFUNDED,payment.getStatus());
    }

    @Test void providerFailureDoesNotPretendCancellationSucceeded() {
        when(order.getId()).thenReturn(42L);
        when(gateway.retrieveSession("cs_test_order")).thenReturn(session("open","unpaid"));
        doThrow(new PaymentProviderException("Unavailable")).when(gateway).expireSession("cs_test_order");
        assertThrows(PaymentProviderException.class, () -> service.cancel(payment));
        assertEquals(PaymentStatus.PENDING,payment.getStatus());
        verify(payments,never()).save(any());
    }
}
