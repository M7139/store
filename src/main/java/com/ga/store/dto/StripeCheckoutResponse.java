package com.ga.store.dto;

import java.math.BigDecimal;

public record StripeCheckoutResponse(String sessionId, String url, BigDecimal amount, String currency) {}
