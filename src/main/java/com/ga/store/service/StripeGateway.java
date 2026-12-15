package com.ga.store.service;

import com.ga.store.config.StripeProperties;
import com.ga.store.exception.PaymentProviderException;
import com.stripe.StripeClient;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.exception.StripeException;
import com.stripe.model.Event;
import com.stripe.model.Refund;
import com.stripe.model.checkout.Session;
import com.stripe.net.RequestOptions;
import com.stripe.net.Webhook;
import com.stripe.param.RefundCreateParams;
import com.stripe.param.checkout.SessionCreateParams;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class StripeGateway {
    private final StripeProperties properties;
    private final String frontendUrl;

    public StripeGateway(StripeProperties properties,
                         @Value("${app.frontend-base-url:http://127.0.0.1:5173}") String frontendUrl) {
        this.properties = properties;
        this.frontendUrl = frontendUrl.replaceAll("/+$", "");
    }

    protected StripeClient client() {
        if (!properties.isEnabled()) {
            throw new PaymentProviderException("Stripe test payments are not configured. Please choose cash on delivery.");
        }
        return StripeClient.builder().setApiKey(properties.getSecretKey())
                .setMaxNetworkRetries(2).setConnectTimeout(5000).setReadTimeout(15000).build();
    }

    public Session createSession(Long orderId, String email, long amountMinor, String checkoutKey) {
        SessionCreateParams params = SessionCreateParams.builder()
                .setMode(SessionCreateParams.Mode.PAYMENT)
                .setBrandingSettings(SessionCreateParams.BrandingSettings.builder()
                        .setDisplayName("Sedar Soaps").setButtonColor("#315548").build())
                .addAllowedPaymentMethodType(SessionCreateParams.AllowedPaymentMethodType.CARD)
                .setCustomerEmail(email)
                .setClientReferenceId(orderId.toString())
                .putMetadata("orderId", orderId.toString())
                .setSuccessUrl(frontendUrl + "/orders/" + orderId + "?stripe=success")
                .setCancelUrl(frontendUrl + "/orders/" + orderId + "?stripe=cancelled")
                .addLineItem(SessionCreateParams.LineItem.builder().setQuantity(1L)
                        .setPriceData(SessionCreateParams.LineItem.PriceData.builder()
                                .setCurrency("usd").setUnitAmount(amountMinor)
                                .setProductData(SessionCreateParams.LineItem.PriceData.ProductData.builder()
                                        .setName("Sedar Soaps - Order #" + orderId)
                                        .setDescription("Test payment only. No real money is charged.").build())
                                .build()).build())
                .build();
        try {
            return client().v1().checkout().sessions().create(params,
                    RequestOptions.builder().setIdempotencyKey(checkoutKey).build());
        } catch (StripeException exception) { throw unavailable(); }
    }

    public Session retrieveSession(String id) {
        try { return client().v1().checkout().sessions().retrieve(id); }
        catch (StripeException exception) { throw unavailable(); }
    }

    public void expireSession(String id) {
        try { client().v1().checkout().sessions().expire(id); }
        catch (StripeException exception) { throw unavailable(); }
    }

    public void refund(Session session) {
        if (session.getPaymentIntent() == null) throw unavailable();
        try {
            Refund refund = client().v1().refunds().create(
                    RefundCreateParams.builder().setPaymentIntent(session.getPaymentIntent()).build(),
                    RequestOptions.builder().setIdempotencyKey("sedar-refund-" + session.getId()).build());
            if (!"succeeded".equals(refund.getStatus())) {
                throw new PaymentProviderException("The test refund is still processing. Please retry cancellation shortly.");
            }
        } catch (StripeException exception) { throw unavailable(); }
    }

    public Event verifyEvent(String payload, String signature) {
        if (!properties.isEnabled()) throw unavailable();
        try { return Webhook.constructEvent(payload, signature, properties.getWebhookSecret()); }
        catch (SignatureVerificationException | RuntimeException exception) {
            throw new IllegalArgumentException("Invalid Stripe webhook signature or payload");
        }
    }

    private PaymentProviderException unavailable() {
        // Do not expose provider errors, request bodies, credentials, or customer data.
        return new PaymentProviderException("Stripe test payments are temporarily unavailable. Please try again.");
    }
}
