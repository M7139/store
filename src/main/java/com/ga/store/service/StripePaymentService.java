package com.ga.store.service;

import com.ga.store.config.StripeProperties;
import com.ga.store.dto.StripeCheckoutResponse;
import com.ga.store.enums.OrderStatus;
import com.ga.store.enums.PaymentMethod;
import com.ga.store.enums.PaymentStatus;
import com.ga.store.exception.InformationExistsException;
import com.ga.store.exception.InformationNotFoundException;
import com.ga.store.exception.PaymentProviderException;
import com.ga.store.model.Order;
import com.ga.store.model.Payment;
import com.ga.store.repository.OrderRepository;
import com.ga.store.repository.PaymentRepository;
import tools.jackson.databind.json.JsonMapper;
import com.stripe.model.Event;
import com.stripe.model.checkout.Session;
import jakarta.transaction.Transactional;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Objects;

@Service
public class StripePaymentService {
    private final StripeGateway gateway;
    private final StripeProperties properties;
    private final OrderRepository orders;
    private final PaymentRepository payments;
    private final UserService users;

    public StripePaymentService(StripeGateway gateway, StripeProperties properties,
                                OrderRepository orders, PaymentRepository payments, UserService users) {
        this.gateway = gateway;
        this.properties = properties;
        this.orders = orders;
        this.payments = payments;
        this.users = users;
    }

    @Transactional
    public StripeCheckoutResponse createCheckout(String email, Long orderId) {
        if (!properties.isEnabled()) {
            throw new PaymentProviderException("Stripe test payments are not configured. Please choose cash on delivery.");
        }
        Order order = ownedOrder(email, orderId);
        if (order.getStatus() != OrderStatus.PENDING) throw conflict("Only pending orders can be paid.");
        Payment payment = payments.findByOrder(order).orElseGet(() -> {
            Payment created = new Payment(order, order.getUser(), order.getTotalAmount(), PaymentMethod.STRIPE);
            created.setStripeAmountMinor(testAmountMinor(order.getTotalAmount(), properties.getTestUsdPerBhd()));
            created.setStripeCurrency("usd");
            return payments.save(created);
        });
        if (payment.getPaymentMethod() != PaymentMethod.STRIPE) throw conflict("This order already uses cash on delivery.");
        if (payment.getStatus() != PaymentStatus.PENDING) throw conflict("This order has already been paid or cancelled.");

        Session session = null;
        if (payment.getStripeSessionId() != null) {
            session = gateway.retrieveSession(payment.getStripeSessionId());
            if ("paid".equals(session.getPaymentStatus())) {
                applyPaid(order, payment, session);
                // Commit reconciliation even if the browser retried an already-paid checkout.
                return new StripeCheckoutResponse(session.getId(), null,
                        BigDecimal.valueOf(payment.getStripeAmountMinor(), 2), payment.getStripeCurrency());
            }
            if ("expired".equals(session.getStatus())) {
                payment.setStripeAttempt(payment.getStripeAttempt() + 1);
                session = null;
            } else if (!"open".equals(session.getStatus())) {
                throw conflict("Stripe is still processing this payment. Refresh the order shortly.");
            }
        }
        if (session == null) {
            // Creation time keeps a recreated development database from reusing a
            // previous database's Stripe idempotency key for the same numeric order ID.
            String checkoutKey = "sedar-checkout-" + orderId + "-" + order.getCreatedAt() + "-" + payment.getStripeAttempt();
            session = gateway.createSession(orderId, email, payment.getStripeAmountMinor(), checkoutKey);
            if (Boolean.TRUE.equals(session.getLivemode())) throw conflict("Only Stripe test sessions are accepted.");
            payment.setStripeSessionId(session.getId());
        }
        payments.save(payment);
        return new StripeCheckoutResponse(session.getId(), session.getUrl(),
                BigDecimal.valueOf(payment.getStripeAmountMinor(), 2), payment.getStripeCurrency());
    }

    @Transactional
    public void refreshPayment(String email, Long orderId) {
        Order order = ownedOrder(email, orderId);
        Payment payment = payments.findByOrder(order).orElseThrow(() -> new InformationNotFoundException("Payment not found"));
        if (payment.getPaymentMethod() == PaymentMethod.STRIPE && payment.getStripeSessionId() != null
                && payment.getStatus() == PaymentStatus.PENDING) {
            applyPaid(order, payment, gateway.retrieveSession(payment.getStripeSessionId()));
        }
    }

    @Transactional
    public void handleWebhook(String payload, String signature) {
        Event event = gateway.verifyEvent(payload, signature);
        if (Boolean.TRUE.equals(event.getLivemode())) throw new IllegalArgumentException("Live Stripe events are not accepted");
        if (!"checkout.session.completed".equals(event.getType())
                && !"checkout.session.async_payment_succeeded".equals(event.getType())) return;
        // Only read the stable object ID from the verified snapshot. Retrieve current
        // provider state using our API version rather than trusting a redirect or stale event.
        String sessionId;
        try {
            sessionId = (String) JsonMapper.builder().build()
                    .readValue(event.getDataObjectDeserializer().getRawJson(), java.util.Map.class).get("id");
            if (sessionId == null || !sessionId.startsWith("cs_test_")) {
                throw new IllegalArgumentException("Invalid test session ID");
            }
        } catch (RuntimeException exception) { throw new IllegalArgumentException("Invalid Stripe event object"); }
        Session session = gateway.retrieveSession(sessionId);
        if (session.getClientReferenceId() == null || session.getMetadata() == null
                || !Objects.equals(session.getClientReferenceId(), session.getMetadata().get("orderId"))) return;
        Long orderId;
        try { orderId = Long.valueOf(session.getClientReferenceId()); }
        catch (NumberFormatException exception) { return; }
        // Use the same order lock as checkout, cancellation and admin transitions.
        // A repeated or simultaneous event can therefore update the payment only once.
        Order order = orders.findByIdForUpdate(orderId).orElse(null);
        if (order == null) return;
        Payment payment = payments.findByOrder(order).orElse(null);
        if (payment == null || !Objects.equals(payment.getStripeSessionId(), sessionId)) return;
        applyPaid(order, payment, session);
    }

    // Called within the order cancellation transaction while the order is locked.
    public void cancel(Payment payment) {
        if (payment.getStatus() == PaymentStatus.REFUNDED || payment.getStatus() == PaymentStatus.CANCELLED) return;
        if (payment.getStripeSessionId() != null) {
            Session session = gateway.retrieveSession(payment.getStripeSessionId());
            validateSession(payment.getOrder(), payment, session);
            if ("paid".equals(session.getPaymentStatus())) {
                gateway.refund(session);
                payment.setStatus(PaymentStatus.REFUNDED);
                payments.save(payment);
                return;
            }
            if ("open".equals(session.getStatus())) gateway.expireSession(session.getId());
            else if (!"expired".equals(session.getStatus())) {
                throw conflict("Stripe is processing this payment. Please retry cancellation shortly.");
            }
        }
        payment.setStatus(PaymentStatus.CANCELLED);
        payments.save(payment);
    }

    private Order ownedOrder(String email, Long orderId) {
        Long userId = users.getUserByEmail(email).getId();
        Order order = orders.findByIdForUpdate(orderId).orElseThrow(() -> new InformationNotFoundException("Order not found"));
        if (!order.getUser().getId().equals(userId)) throw new InformationNotFoundException("Order not found");
        return order;
    }

    private void applyPaid(Order order, Payment payment, Session session) {
        validateSession(order, payment, session);
        if (!"paid".equals(session.getPaymentStatus())) return;
        if (payment.getStatus() == PaymentStatus.PAID || payment.getStatus() == PaymentStatus.REFUNDED) return;
        if (order.getStatus() == OrderStatus.CANCELLED) {
            // Defensive reconciliation if a provider completed payment during cancellation.
            gateway.refund(session);
            payment.setStatus(PaymentStatus.REFUNDED);
        } else {
            payment.setStatus(PaymentStatus.PAID);
        }
        payments.save(payment);
    }

    private void validateSession(Order order, Payment payment, Session session) {
        if (payment.getPaymentMethod() != PaymentMethod.STRIPE || Boolean.TRUE.equals(session.getLivemode())
                || !Objects.equals(session.getId(), payment.getStripeSessionId())
                || !Objects.equals(session.getAmountTotal(), payment.getStripeAmountMinor())
                || !Objects.equals(session.getCurrency(), payment.getStripeCurrency())
                || !Objects.equals(session.getClientReferenceId(), order.getId().toString())
                || session.getMetadata() == null
                || !Objects.equals(session.getMetadata().get("orderId"), order.getId().toString())) {
            throw conflict("Stripe payment details do not match this order.");
        }
    }

    public static long testAmountMinor(BigDecimal bhdAmount, BigDecimal demoRate) {
        long amount = bhdAmount.multiply(demoRate).movePointRight(2).setScale(0, RoundingMode.HALF_UP).longValueExact();
        if (amount < 50 || amount > 99_999_999L) {
            throw new IllegalArgumentException("Stripe test checkout must be between USD 0.50 and USD 999,999.99. Choose cash on delivery for this order.");
        }
        return amount;
    }

    private InformationExistsException conflict(String message) { return new InformationExistsException(message); }
}
