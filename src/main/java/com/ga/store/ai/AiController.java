package com.ga.store.ai;

import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseCookie;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.Map;

@RestController
@RequestMapping("/api/ai")
@Profile("dev")
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class AiController {
    public record FinderRequest(@NotBlank @Size(max=1000) String prompt,
                                @DecimalMin("0.01") @DecimalMax("999999.99") BigDecimal maximumBudget, @Positive Long categoryId) {}
    public record ConnectRequest(@Size(max=256) String clientId) {}
    public record ModelRequest(@NotBlank @Size(max=100) String slug) {}
    private final ChatGptConnection connection;
    private final AiService ai;
    public AiController(ChatGptConnection connection,AiService ai) { this.connection=connection; this.ai=ai; }

    @GetMapping("/status")
    public Map<String,Object> status() { return Map.of("enabled",true,"connected",connection.connected(),"mode","chatgpt-plan-local-demo"); }

    @PostMapping("/finder")
    public AiService.FinderResult find(Authentication auth,@Valid @RequestBody FinderRequest request) {
        return ai.find(auth.getName(),request.prompt(),request.maximumBudget(),request.categoryId());
    }
    @GetMapping("/admin/connection")
    @PreAuthorize("hasRole('ADMIN')")
    public ChatGptConnection.Status connection() { return connection.status(); }

    @PostMapping("/admin/connect")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String,String> connect(@Valid @RequestBody ConnectRequest request,HttpServletResponse response,
                                     @RequestHeader(value="Origin",required=false) String origin) {
        if (origin!=null && !origin.startsWith("http://127.0.0.1:")) {
            throw new AiException(400,"local_origin","Open this demo at http://127.0.0.1:5173 before connecting ChatGPT.");
        }
        var start=connection.begin(request.clientId());
        response.addHeader("Set-Cookie",ResponseCookie.from("SEDAR_AI_OAUTH",start.browserBinding()).httpOnly(true)
                .sameSite("Lax").path("/auth/callback").maxAge(Duration.ofMinutes(10)).build().toString());
        response.setHeader("Cache-Control","no-store");
        return Map.of("authorizationUrl",start.authorizationUrl());
    }
    @PutMapping("/admin/model")
    @PreAuthorize("hasRole('ADMIN')")
    public void model(@Valid @RequestBody ModelRequest request) { connection.selectModel(request.slug()); }

    @DeleteMapping("/admin/connection")
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String,Boolean> disconnect() { return Map.of("remoteRevocationConfirmed",connection.disconnect()); }
}
