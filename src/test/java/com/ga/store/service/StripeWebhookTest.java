package com.ga.store.service;

import com.ga.store.config.StripeProperties;
import com.ga.store.enums.PaymentMethod;
import com.ga.store.enums.PaymentStatus;
import com.ga.store.model.Order;
import com.ga.store.model.Payment;
import com.ga.store.repository.OrderRepository;
import com.ga.store.repository.PaymentRepository;
import com.stripe.model.checkout.Session;
import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class StripeWebhookTest {
    private StripeProperties properties() {
        StripeProperties properties = new StripeProperties();
        properties.setSecretKey("sk_test_fixture"); properties.setWebhookSecret("whsec_fixture");
        return properties;
    }
    private String payload() {
        return "{\"id\":\"evt_fixture\",\"object\":\"event\",\"api_version\":\"2020-08-27\",\"livemode\":false,"
                + "\"type\":\"checkout.session.completed\",\"data\":{\"object\":{\"id\":\"cs_test_fixture\",\"object\":\"checkout.session\"}}}";
    }
    private String sign(String payload,long time) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("whsec_fixture".getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
        String signature = HexFormat.of().formatHex(mac.doFinal((time + "." + payload).getBytes(StandardCharsets.UTF_8)));
        return "t=" + time + ",v1=" + signature;
    }
    @Test void acceptsGenuineSignatureAndRejectsTamperingAndOldSignatures() throws Exception {
        StripeGateway gateway = new StripeGateway(properties(),"http://localhost:5173");
        String payload = payload(); long now = Instant.now().getEpochSecond();
        assertEquals("evt_fixture",gateway.verifyEvent(payload,sign(payload,now)).getId());
        assertThrows(IllegalArgumentException.class, () -> gateway.verifyEvent(payload + " ",sign(payload,now)));
        assertThrows(IllegalArgumentException.class, () -> gateway.verifyEvent(payload,sign(payload,now - 600)));
    }
    @Test void duplicateSignedEventsAreIdempotentAndWorkAcrossWebhookApiVersions() throws Exception {
        StripeProperties properties = properties();
        StripeGateway gateway = spy(new StripeGateway(properties,"http://localhost:5173"));
        OrderRepository orders = mock(OrderRepository.class); PaymentRepository payments = mock(PaymentRepository.class);
        Order order = mock(Order.class); when(order.getId()).thenReturn(42L);
        when(orders.findByIdForUpdate(42L)).thenReturn(Optional.of(order));
        Payment payment = new Payment(order,null,new BigDecimal("2.50"),PaymentMethod.STRIPE);
        payment.setStripeSessionId("cs_test_fixture"); payment.setStripeAmountMinor(663L); payment.setStripeCurrency("usd");
        when(payments.findByOrder(order)).thenReturn(Optional.of(payment));
        Session session = new Session(); session.setId("cs_test_fixture"); session.setLivemode(false);
        session.setAmountTotal(663L); session.setCurrency("usd"); session.setPaymentStatus("paid");
        session.setClientReferenceId("42"); session.setMetadata(Map.of("orderId","42"));
        doReturn(session).when(gateway).retrieveSession("cs_test_fixture");
        StripePaymentService service = new StripePaymentService(gateway,properties,orders,payments,mock(UserService.class));
        String payload = payload(); String signature = sign(payload,Instant.now().getEpochSecond());
        service.handleWebhook(payload,signature); service.handleWebhook(payload,signature);
        assertEquals(PaymentStatus.PAID,payment.getStatus());
        verify(payments,times(1)).save(payment);
    }
}
