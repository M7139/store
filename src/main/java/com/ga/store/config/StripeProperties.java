package com.ga.store.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

@Component
@ConfigurationProperties(prefix = "app.stripe")
public class StripeProperties {
    private String secretKey = "";
    private String webhookSecret = "";
    // Demonstration conversion only. This integration deliberately accepts test keys only.
    private BigDecimal testUsdPerBhd = new BigDecimal("2.65");

    public String getSecretKey() { return secretKey; }
    public void setSecretKey(String value) { secretKey = value; }
    public String getWebhookSecret() { return webhookSecret; }
    public void setWebhookSecret(String value) { webhookSecret = value; }
    public BigDecimal getTestUsdPerBhd() { return testUsdPerBhd; }
    public void setTestUsdPerBhd(BigDecimal value) { testUsdPerBhd = value; }
    public boolean isEnabled() {
        return secretKey != null && secretKey.startsWith("sk_test_")
                && webhookSecret != null && webhookSecret.startsWith("whsec_")
                && testUsdPerBhd != null && testUsdPerBhd.signum() > 0;
    }
}
