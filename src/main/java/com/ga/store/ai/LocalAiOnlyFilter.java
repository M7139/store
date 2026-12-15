package com.ga.store.ai;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.util.Set;

/** The subscription connection is deliberately restricted to this computer and local origins. */
@Component
@Profile("dev")
@Order(-200)
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class LocalAiOnlyFilter extends OncePerRequestFilter {
    private static final Set<String> HOSTS = Set.of("127.0.0.1", "localhost", "[::1]");
    @Override protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/api/ai/") && !request.getRequestURI().equals("/auth/callback");
    }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                              FilterChain chain) throws IOException, ServletException {
        boolean allowed;
        try {
            allowed = InetAddress.getByName(request.getRemoteAddr()).isLoopbackAddress()
                    && HOSTS.contains(request.getServerName());
            String origin = request.getHeader("Origin");
            if (origin != null) {
                URI uri = URI.create(origin);
                allowed &= "http".equals(uri.getScheme()) && HOSTS.contains(uri.getHost())
                        && Set.of(5173,4173,9091).contains(uri.getPort());
            }
        } catch (RuntimeException exception) { allowed = false; }
        if (!allowed) { response.sendError(403,"AI is available only in the local demonstration."); return; }
        chain.doFilter(request,response);
    }
}
