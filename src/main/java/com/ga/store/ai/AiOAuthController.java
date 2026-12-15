package com.ga.store.ai;

import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ResponseCookie;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

@RestController
@Profile("dev")
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class AiOAuthController {
    private final ChatGptConnection connection;
    public AiOAuthController(ChatGptConnection connection) { this.connection=connection; }
    @GetMapping("/auth/callback")
    public void callback(@RequestParam(required=false) String state,@RequestParam(required=false) String code,
                         @RequestParam(name="client_id",required=false) String clientId,@RequestParam(required=false) String error,
                         @CookieValue(name="SEDAR_AI_OAUTH",required=false) String binding,HttpServletResponse response) throws IOException {
        String result="connected";
        try { connection.complete(state,binding,code,clientId,error); }
        catch (AiException exception) { result=exception.getMessage(); }
        catch (RuntimeException exception) { result="ChatGPT could not be connected. Please start again from AI settings."; }
        response.addHeader("Set-Cookie",ResponseCookie.from("SEDAR_AI_OAUTH","").httpOnly(true).sameSite("Lax").path("/auth/callback").maxAge(0).build().toString());
        response.setHeader("Cache-Control","no-store");
        response.setHeader("Referrer-Policy","no-referrer");
        response.sendRedirect(connection.returnUrl(result));
    }
}
