package com.ga.store.service;

import com.ga.store.dto.PaymentRequest;
import com.ga.store.enums.PaymentMethod;
import com.ga.store.enums.PaymentStatus;
import com.ga.store.exception.InformationExistsException;
import com.ga.store.model.Order;
import com.ga.store.model.Payment;
import com.ga.store.repository.OrderRepository;
import com.ga.store.repository.PaymentRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PaymentServiceTest {
    private PaymentRepository repository;
    private StripePaymentService stripe;
    private PaymentService service;
    private Order order;
    private Payment payment;

    @BeforeEach void setup() {
        repository = mock(PaymentRepository.class); stripe = mock(StripePaymentService.class);
        service = new PaymentService(repository,mock(OrderRepository.class),mock(UserService.class),stripe);
        order = new Order(); payment = new Payment(order,null,new BigDecimal("5.00"),PaymentMethod.STRIPE);
    }

    @Test void stripeCannotBypassCheckoutUsingLegacyPaymentEndpoint() {
        PaymentRequest request = new PaymentRequest(); request.setPaymentMethod(PaymentMethod.STRIPE);
        assertThrows(IllegalArgumentException.class, () -> service.createPayment("customer@test.com",1L,request));
        verifyNoInteractions(repository);
    }
    @Test void confirmationRequiresPaidStripeButPendingCashIsAllowed() {
        when(repository.findByOrder(order)).thenReturn(Optional.of(payment));
        assertThrows(InformationExistsException.class, () -> service.requirePaymentForConfirmation(order));
        payment.setStatus(PaymentStatus.PAID);
        assertDoesNotThrow(() -> service.requirePaymentForConfirmation(order));
        payment.setPaymentMethod(PaymentMethod.CASH_ON_DELIVERY); payment.setStatus(PaymentStatus.PENDING);
        assertDoesNotThrow(() -> service.requirePaymentForConfirmation(order));
    }
    @Test void deliveryDoesNotCollectAnAlreadyPaidStripePaymentAgain() {
        payment.setStatus(PaymentStatus.PAID); when(repository.findByOrder(order)).thenReturn(Optional.of(payment));
        service.markPaymentAsPaid(order);
        assertEquals(PaymentStatus.PAID,payment.getStatus());
        verify(repository,never()).save(any());
    }
    @Test void deliveryCannotMarkAnUnpaidStripePaymentPaid() {
        when(repository.findByOrder(order)).thenReturn(Optional.of(payment));
        assertThrows(InformationExistsException.class, () -> service.markPaymentAsPaid(order));
    }
    @Test void stripeCancellationUsesProviderRefundOrExpiration() {
        when(repository.findByOrder(order)).thenReturn(Optional.of(payment));
        service.cancelPayment(order); verify(stripe).cancel(payment);
    }
}
