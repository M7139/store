package com.ga.store.service;

import com.ga.store.config.StripeProperties;
import com.stripe.StripeClient;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;

class StripeGatewayTest {
    @Test void sdkSendsServerQuoteCardFilterBrandAndIdempotencyKey() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        AtomicReference<Map<String,String>> received = new AtomicReference<>();
        AtomicReference<String> idempotency = new AtomicReference<>();
        server.createContext("/v1/checkout/sessions", exchange -> {
            String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
            received.set(Arrays.stream(body.split("&")).map(pair -> pair.split("=",2)).collect(Collectors.toMap(
                    pair -> URLDecoder.decode(pair[0],StandardCharsets.UTF_8),
                    pair -> URLDecoder.decode(pair.length > 1 ? pair[1] : "",StandardCharsets.UTF_8))));
            idempotency.set(exchange.getRequestHeaders().getFirst("Idempotency-Key"));
            byte[] response = "{\"id\":\"cs_test_fixture\",\"object\":\"checkout.session\",\"url\":\"https://checkout.stripe.com/c/pay/cs_test_fixture\",\"livemode\":false}"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type","application/json");
            exchange.sendResponseHeaders(200,response.length);
            exchange.getResponseBody().write(response); exchange.close();
        });
        server.start();
        try {
            StripeGateway gateway = new StripeGateway(new StripeProperties(),"http://127.0.0.1:5173") {
                @Override protected StripeClient client() {
                    return StripeClient.builder().setApiKey("sk_test_fixture")
                            .setApiBase("http://127.0.0.1:" + server.getAddress().getPort()).build();
                }
            };
            var response = gateway.createSession(42L,"customer@example.com",663L,"sedar-checkout-fixture-42-0");
            Map<String,String> params = received.get();
            assertEquals("cs_test_fixture",response.getId());
            assertEquals("payment",params.get("mode"));
            assertEquals("card",params.get("allowed_payment_method_types[0]"));
            assertEquals("663",params.get("line_items[0][price_data][unit_amount]"));
            assertEquals("usd",params.get("line_items[0][price_data][currency]"));
            assertEquals("42",params.get("client_reference_id"));
            assertEquals("42",params.get("metadata[orderId]"));
            assertEquals("Sedar Soaps",params.get("branding_settings[display_name]"));
            assertEquals("sedar-checkout-fixture-42-0",idempotency.get());
            assertEquals("http://127.0.0.1:5173/orders/42?stripe=success",params.get("success_url"));
            assertEquals("http://127.0.0.1:5173/orders/42?stripe=cancelled",params.get("cancel_url"));
            assertFalse(params.containsKey("allow_promotion_codes"));
        } finally { server.stop(0); }
    }
}
