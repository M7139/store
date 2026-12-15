package com.ga.store.ai;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import tools.jackson.databind.JsonNode;

import java.net.URI;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Service
@Profile("dev")
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class ChatGptConnection {
    private static final String AUTH = "https://auth.openai.com/api/accounts/authorize";
    private static final String TOKEN = "https://auth.openai.com/api/accounts/oauth/token";
    private static final String CALLBACK = "http://127.0.0.1:9091/auth/callback";
    private static final String RESOURCE = "https://api.openai.com/v1";
    private static final String SCOPES = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
    public record Model(String slug,String displayName) {}
    public record Registration(String clientId,String label,boolean selected) {}
    public record Status(boolean connected,boolean planEnabled,String email,String model,List<Model> models,List<Registration> registrations,String issue,boolean signedIn) {}
    public record Start(String authorizationUrl,String browserBinding) {}
    public record InferenceContext(String accessToken,String model) {
        @Override public String toString() { return "ChatGPT inference [credentials redacted]"; }
    }
    private record Attempt(String state,String nonce,String verifier,String browserBinding,String clientId,long expiresAt) {}
    private final ChatGptStore store;
    private final ChatGptHttp http;
    private final String frontend;
    private final JwtDecoder decoder;
    private final Map<String,Attempt> pending = new HashMap<>();
    private List<Model> models = List.of();
    private long modelsExpireAt;
    private final SecureRandom random = new SecureRandom();

    @org.springframework.beans.factory.annotation.Autowired
    public ChatGptConnection(ChatGptStore store,ChatGptHttp http,
            @Value("${app.frontend-base-url:http://127.0.0.1:5173}") String frontend) {
        this(store,http,frontend,defaultDecoder());
    }
    ChatGptConnection(ChatGptStore store,ChatGptHttp http,String frontend,JwtDecoder decoder) {
        this.store = store; this.http = http;
        URI uri = URI.create(frontend);
        if (!"http".equals(uri.getScheme()) || !"127.0.0.1".equals(uri.getHost()) || !Set.of(5173,4173).contains(uri.getPort())) {
            throw new IllegalArgumentException("Local ChatGPT demo requires APP_FRONTEND_BASE_URL=http://127.0.0.1:5173 or port 4173");
        }
        this.frontend = frontend.replaceAll("/+$","");
        this.decoder=decoder;
    }

    private static JwtDecoder defaultDecoder() {
        NimbusJwtDecoder decoder=NimbusJwtDecoder.withJwkSetUri("https://auth.openai.com/.well-known/jwks.json").build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(new JwtTimestampValidator(Duration.ofSeconds(5)),new JwtIssuerValidator("https://auth.openai.com")));
        return decoder;
    }

    public synchronized Start begin(String selectedClientId) {
        pending.values().removeIf(attempt -> attempt.expiresAt() <= now());
        if (pending.size() >= 5) throw new AiException(429,"sign_in_limit","Finish the open ChatGPT sign-in window before starting another.");
        ChatGptStore.State saved = store.read();
        ChatGptStore.Profile profile = selectedClientId == null ? null : saved.profiles().get(selectedClientId);
        if (selectedClientId != null && profile == null) throw new AiException(400,"unknown_account","Choose a saved account or connect a new one.");
        Attempt attempt = new Attempt(secret(),secret(),secret(),secret(),profile == null ? null : profile.clientId(),now()+600);
        pending.put(attempt.state(),attempt);
        Map<String,String> query = new LinkedHashMap<>();
        query.put("client_id",profile == null ? "dynamic_agent_client" : profile.clientId());
        if (profile == null) query.put("agent_name_hint","Sedar Soaps Local Demo");
        query.put("ext_agent_host_id",saved.hostId());
        if (profile != null && profile.idToken() != null) query.put("id_token_hint",profile.idToken());
        query.put("response_type","code"); query.put("redirect_uri",CALLBACK); query.put("scope",SCOPES);
        query.put("resource",RESOURCE); query.put("state",attempt.state()); query.put("nonce",attempt.nonce());
        query.put("code_challenge_method","S256"); query.put("code_challenge",challenge(attempt.verifier()));
        return new Start(AUTH + "?" + query.entrySet().stream().map(entry -> ChatGptHttp.encode(entry.getKey())+"="+ChatGptHttp.encode(entry.getValue())).collect(java.util.stream.Collectors.joining("&")),attempt.browserBinding());
    }

    public synchronized void complete(String state,String binding,String code,String returnedClientId,String error) {
        Attempt attempt = state == null ? null : pending.get(state);
        if (attempt == null || attempt.expiresAt() <= now() || binding == null
                || !MessageDigest.isEqual(binding.getBytes(java.nio.charset.StandardCharsets.UTF_8),attempt.browserBinding().getBytes(java.nio.charset.StandardCharsets.UTF_8))) {
            throw new AiException(400,"invalid_sign_in","ChatGPT sign-in expired or could not be verified. Start again from AI settings.");
        }
        pending.remove(state);
        if (error != null) throw new AiException(400,"consent_declined","ChatGPT sign-in was cancelled. You can reconnect when ready.");
        String clientId = attempt.clientId() == null ? returnedClientId : attempt.clientId();
        if (clientId == null || clientId.isBlank() || clientId.equals("dynamic_agent_client") || clientId.length()>256
                || (attempt.clientId()!=null && returnedClientId!=null && !attempt.clientId().equals(returnedClientId))) {
            throw new AiException(400,"invalid_sign_in","ChatGPT did not return the expected account registration.");
        }
        ChatGptStore.Profile prior = store.read().profiles().get(clientId);
        if (prior == null) {
            prior = new ChatGptStore.Profile(clientId,null,null,null,null,null,"",0,0,null);
            store.put(prior,false); // Retain registration even when the code exchange needs a retry.
        }
        if (code == null || code.isBlank()) throw new AiException(400,"invalid_sign_in","No ChatGPT authorization code was returned.");
        JsonNode tokens = http.form(TOKEN,Map.of("grant_type","authorization_code","client_id",clientId,
                "code",code,"code_verifier",attempt.verifier(),"redirect_uri",CALLBACK,"resource",RESOURCE));
        Jwt identity;
        try {
            identity = decoder.decode(tokens.path("id_token").asText());
            if (!identity.getAudience().contains(clientId) || !attempt.nonce().equals(identity.getClaimAsString("nonce"))
                    || identity.getSubject() == null || identity.getSubject().isBlank()
                    || identity.getExpiresAt()==null || identity.getIssuedAt()==null
                    || (prior.subject()!=null && !prior.subject().equals(identity.getSubject()))) throw new IllegalArgumentException();
        } catch (RuntimeException exception) { throw new AiException(400,"invalid_identity","The ChatGPT account identity could not be verified. Please reconnect."); }
        String scope = tokens.path("scope").asText("");
        ChatGptStore.Profile profile = new ChatGptStore.Profile(clientId,identity.getSubject(),identity.getClaimAsString("email"),
                nullable(tokens,"access_token"),nullable(tokens,"refresh_token"),tokens.path("id_token").asText(),scope,
                now()+tokens.path("expires_in").asLong(3600),tokens.path("earliest_refresh_at").asLong(0),prior.model());
        store.put(profile,true); clearModels();
    }

    public synchronized boolean connected() {
        ChatGptStore.Profile profile = store.selected();
        return profile != null && profile.accessToken()!=null && profile.granted();
    }
    public synchronized String accessToken() {
        ChatGptStore.Profile profile = store.selected();
        if (profile == null || profile.accessToken()==null || !profile.granted()) {
            throw new AiException(409,"not_connected","Connect a ChatGPT account with plan usage enabled in the demo's AI settings.");
        }
        if (profile.expiresAt() <= now()+60 && profile.earliestRefreshAt() <= now()) {
            if (profile.refreshToken()==null) throw new AiException(409,"reconnect","Reconnect your ChatGPT account in AI settings.");
            JsonNode tokens = http.form(TOKEN,Map.of("grant_type","refresh_token","client_id",profile.clientId(),
                    "refresh_token",profile.refreshToken(),"resource",RESOURCE));
            String access = nullable(tokens,"access_token"); String refresh = nullable(tokens,"refresh_token");
            if (access==null || refresh==null) throw new AiException(409,"reconnect","ChatGPT could not renew this connection. Reconnect in AI settings.");
            profile = new ChatGptStore.Profile(profile.clientId(),profile.subject(),profile.email(),access,refresh,profile.idToken(),
                    tokens.path("scope").asText(profile.scope()),now()+tokens.path("expires_in").asLong(3600),
                    tokens.path("earliest_refresh_at").asLong(0),profile.model());
            store.put(profile,true);
            if (!profile.granted()) throw new AiException(403,"plan_unavailable","ChatGPT plan usage permission is no longer enabled. Reconnect to grant access.");
        }
        if (profile.expiresAt() <= now()) throw new AiException(409,"reconnect","Your ChatGPT connection expired. Please reconnect.");
        return profile.accessToken();
    }
    public synchronized List<Model> models() {
        if (modelsExpireAt>now() && !models.isEmpty()) return models;
        JsonNode response = http.get("https://api.openai.com/v1/models",accessToken());
        List<Model> available = new ArrayList<>();
        for (JsonNode model : response.path("models")) {
            if (model.path("visibility").asText().equals("list") && !model.path("slug").asText().isBlank()) {
                available.add(new Model(model.path("slug").asText(),model.path("display_name").asText(model.path("slug").asText())));
            }
        }
        if (available.isEmpty()) throw new AiException(403,"no_models","This ChatGPT account did not provide any eligible AI models.");
        models = List.copyOf(available); modelsExpireAt = now()+300;
        return models;
    }
    public synchronized String selectedModel() {
        List<Model> available = models(); String selected = store.selected().model();
        return available.stream().map(Model::slug).filter(slug -> slug.equals(selected)).findFirst().orElse(available.get(0).slug());
    }
    public synchronized InferenceContext inferenceContext() {
        // Snapshot one account's model and credentials together before releasing the lock.
        String token=accessToken(); return new InferenceContext(token,selectedModel());
    }
    public synchronized void selectModel(String slug) {
        if (models().stream().noneMatch(model -> model.slug().equals(slug))) throw new AiException(400,"invalid_model","Choose a model available to this ChatGPT account.");
        store.put(store.selected().withModel(slug),true);
    }
    public synchronized Status status() {
        ChatGptStore.State state = store.read(); ChatGptStore.Profile selected = store.selected();
        List<Registration> registrations = state.profiles().values().stream().map(profile ->
                new Registration(profile.clientId(),profile.email()==null ? "Saved registration" : profile.email(),Objects.equals(state.selectedClientId(),profile.clientId()))).toList();
        boolean connected = connected(); List<Model> available=List.of(); String model=null; String issue=null;
        if (connected) {
            try { available=models(); model=selectedModel(); }
            catch (AiException exception) { issue=exception.getMessage(); }
        }
        selected=store.selected(); connected=connected();
        return new Status(connected,selected!=null && selected.granted(),selected==null ? null : selected.email(),
                model,available,registrations,issue,selected!=null && selected.accessToken()!=null);
    }
    public synchronized boolean disconnect() {
        ChatGptStore.Profile profile = store.selected(); if (profile == null) return true;
        boolean revoked = profile.refreshToken()==null;
        try {
            if (!revoked) {
                String endpoint = http.get("https://auth.openai.com/.well-known/openid-configuration",null).path("revocation_endpoint").asText();
                if (!endpoint.startsWith("https://auth.openai.com/")) throw new IllegalArgumentException();
                http.form(endpoint,Map.of("token",profile.refreshToken(),"token_type_hint","refresh_token","client_id",profile.clientId()));
                revoked = true;
            }
        } catch (RuntimeException ignored) { /* Local sign-out still clears credentials; UI reports unconfirmed revocation. */ }
        finally { store.put(profile.withoutTokens(),true); clearModels(); pending.clear(); }
        return revoked;
    }
    public String returnUrl(String result) { return frontend+"/admin/ai?connection="+ChatGptHttp.encode(result); }
    private void clearModels() { models = List.of(); modelsExpireAt=0; }
    private String secret() { byte[] bytes = new byte[32]; random.nextBytes(bytes); return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes); }
    static String challenge(String verifier) {
        try { return Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(java.nio.charset.StandardCharsets.US_ASCII))); }
        catch (java.security.NoSuchAlgorithmException exception) { throw new IllegalStateException(exception); }
    }
    private long now() { return Instant.now().getEpochSecond(); }
    private String nullable(JsonNode node,String key) { String value=node.path(key).asText(""); return value.isBlank()?null:value; }
}
