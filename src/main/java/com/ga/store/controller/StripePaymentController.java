package com.ga.store.controller;

import com.ga.store.config.StripeProperties;
import com.ga.store.dto.PaymentResponse;
import com.ga.store.dto.StripeCheckoutResponse;
import com.ga.store.service.PaymentService;
import com.ga.store.service.StripePaymentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirements;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;

@RestController
@RequestMapping("/api/payments")
public class StripePaymentController {
    private final StripePaymentService stripe;
    private final PaymentService payments;
    private final StripeProperties properties;

    public StripePaymentController(StripePaymentService stripe, PaymentService payments, StripeProperties properties) {
        this.stripe = stripe;
        this.payments = payments;
        this.properties = properties;
    }

    public record PaymentOptions(boolean stripeEnabled, boolean testMode, String storeCurrency,
                                 String stripeCurrency, BigDecimal usdPerBhd) {}

    @GetMapping("/options")
    @SecurityRequirements
    public PaymentOptions options() {
        return new PaymentOptions(properties.isEnabled(), true, "BHD", "USD", properties.getTestUsdPerBhd());
    }

    @PostMapping("/orders/{orderId}/stripe/checkout")
    @Operation(summary = "Start or resume Stripe test Checkout for your pending order")
    public StripeCheckoutResponse checkout(Authentication authentication, @PathVariable Long orderId) {
        return stripe.createCheckout(authentication.getName(), orderId);
    }

    @PostMapping("/orders/{orderId}/stripe/refresh")
    @Operation(summary = "Reconcile your payment with Stripe's current test-session state")
    public PaymentResponse refresh(Authentication authentication, @PathVariable Long orderId) {
        stripe.refreshPayment(authentication.getName(), orderId);
        return payments.getPaymentByOrder(authentication.getName(), orderId);
    }

    @PostMapping("/stripe/webhook")
    @SecurityRequirements
    public void webhook(@RequestBody String payload, @RequestHeader("Stripe-Signature") String signature) {
        stripe.handleWebhook(payload, signature);
    }
}
