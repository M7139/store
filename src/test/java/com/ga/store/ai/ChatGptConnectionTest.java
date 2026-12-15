package com.ga.store.ai;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class ChatGptConnectionTest {
    @TempDir Path directory;
    private ChatGptStore store;
    private ChatGptHttp http;
    private JwtDecoder decoder;
    private ChatGptConnection connection;
    private final JsonMapper json=JsonMapper.builder().build();
    @BeforeEach void setup() {
        store=new ChatGptStore(directory); http=mock(ChatGptHttp.class); decoder=mock(JwtDecoder.class);
        connection=new ChatGptConnection(store,http,"http://127.0.0.1:5173",decoder);
    }
    private Map<String,String> query(ChatGptConnection.Start start) {
        return Arrays.stream(URI.create(start.authorizationUrl()).getRawQuery().split("&"))
                .map(pair->pair.split("=",2)).collect(Collectors.toMap(pair->pair[0],pair->URLDecoder.decode(pair[1],StandardCharsets.UTF_8)));
    }
    private void mockIdentity(String nonce,String audience,String subject) {
        when(decoder.decode("fixture-id-token")).thenReturn(Jwt.withTokenValue("fixture-id-token").header("alg","RS256")
                .claim("sub",subject).claim("aud",List.of(audience)).claim("nonce",nonce).claim("email","owner@example.com")
                .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(3600)).build());
        when(http.form(anyString(),anyMap())).thenReturn(json.readTree("{\"access_token\":\"fixture-access\",\"refresh_token\":\"fixture-refresh\",\"id_token\":\"fixture-id-token\",\"expires_in\":3600,\"scope\":\"openid email chatgpt.tokens.use.direct\"}"));
    }
    @Test void usesFreshPkceStateAndNonceWithOneStableHostIdentity() {
        var first=query(connection.begin(null)); var second=query(connection.begin(null));
        assertEquals("dynamic_agent_client",first.get("client_id"));
        assertEquals("http://127.0.0.1:9091/auth/callback",first.get("redirect_uri"));
        assertEquals("https://api.openai.com/v1",first.get("resource"));
        assertTrue(first.get("scope").contains("chatgpt.tokens.use.direct"));
        assertEquals(first.get("ext_agent_host_id"),second.get("ext_agent_host_id"));
        assertNotEquals(first.get("state"),second.get("state")); assertNotEquals(first.get("nonce"),second.get("nonce"));
        assertNotEquals(first.get("code_challenge"),second.get("code_challenge"));
        assertFalse(first.containsKey("client_secret"));
        assertEquals(store.read().hostId(),new ChatGptStore(directory).read().hostId());
    }
    @Test void rejectsWrongStateOrBrowserBeforeExchangingAnyCode() {
        var start=connection.begin(null); var query=query(start);
        assertThrows(AiException.class,()->connection.complete("wrong",start.browserBinding(),"code","oaiapp_fixture",null));
        assertThrows(AiException.class,()->connection.complete(query.get("state"),"wrong","code","oaiapp_fixture",null));
        verifyNoInteractions(http,decoder);
    }
    @Test void validatesAndPersistsOnlyTheIssuedClientAndConsumesStateOnce() {
        var start=connection.begin(null); var query=query(start); mockIdentity(query.get("nonce"),"oaiapp_fixture","owner");
        connection.complete(query.get("state"),start.browserBinding(),"code","oaiapp_fixture",null);
        assertTrue(connection.connected()); assertEquals("fixture-access",connection.accessToken());
        assertEquals("oaiapp_fixture",new ChatGptStore(directory).selected().clientId());
        var parameters=org.mockito.ArgumentCaptor.forClass(Map.class); verify(http).form(eq("https://auth.openai.com/api/accounts/oauth/token"),parameters.capture());
        assertEquals("oaiapp_fixture",parameters.getValue().get("client_id"));
        assertEquals(query.get("code_challenge"),ChatGptConnection.challenge((String)parameters.getValue().get("code_verifier")));
        assertThrows(AiException.class,()->connection.complete(query.get("state"),start.browserBinding(),"code","oaiapp_fixture",null));
        verify(http,times(1)).form(anyString(),anyMap());
        assertFalse(store.selected().toString().contains("fixture-access"));
    }
    @Test void refusesNonceOrAudienceMismatchAndDoesNotActivateTokens() {
        var start=connection.begin(null); var query=query(start); mockIdentity("wrong-nonce","wrong-audience","owner");
        assertThrows(AiException.class,()->connection.complete(query.get("state"),start.browserBinding(),"code","oaiapp_fixture",null));
        assertFalse(connection.connected()); assertNull(store.selected());
        assertTrue(store.read().profiles().containsKey("oaiapp_fixture"));
    }
    @Test void identityOnlyConsentCannotAuthorizeAiRequests() {
        store.put(new ChatGptStore.Profile("oaiapp_fixture","owner","owner@example.com","fixture-access",null,null,"openid email",Instant.now().getEpochSecond()+3600,0,null),true);
        assertFalse(connection.connected()); assertThrows(AiException.class,()->connection.accessToken());
        verifyNoInteractions(http);
    }
    @Test void reusesSavedClientForReauthorizationAndRejectsASwappedClient() {
        store.put(new ChatGptStore.Profile("oaiapp_fixture","owner","owner@example.com",null,null,null,"",0,0,null),true);
        var start=connection.begin("oaiapp_fixture");var query=query(start);
        assertEquals("oaiapp_fixture",query.get("client_id")); assertFalse(query.containsKey("agent_name_hint"));
        assertThrows(AiException.class,()->connection.complete(query.get("state"),start.browserBinding(),"code","oaiapp_other",null));
        verifyNoInteractions(http,decoder);
    }
    @Test void refreshesWithTheSavedClientAndReplacesRotatingRefreshToken() {
        store.put(new ChatGptStore.Profile("oaiapp_fixture","owner","owner@example.com","old-access","old-refresh",null,"chatgpt.tokens.use.direct",0,0,null),true);
        when(http.form(anyString(),anyMap())).thenReturn(json.readTree("{\"access_token\":\"new-access\",\"refresh_token\":\"new-refresh\",\"expires_in\":3600}"));
        assertEquals("new-access",connection.accessToken()); assertEquals("new-refresh",store.selected().refreshToken());
        assertEquals("new-access",connection.accessToken()); verify(http,times(1)).form(anyString(),anyMap());
    }
    @Test void discoversAccountModelsAndRejectsUnavailableSelections() {
        store.put(new ChatGptStore.Profile("oaiapp_fixture","owner","owner@example.com","access",null,null,"chatgpt.tokens.use.direct",Instant.now().getEpochSecond()+3600,0,null),true);
        when(http.get("https://api.openai.com/v1/models","access")).thenReturn(json.readTree("{\"models\":[{\"slug\":\"account-model\",\"display_name\":\"Available model\",\"visibility\":\"list\"},{\"slug\":\"hidden\",\"visibility\":\"hide\"}]}"));
        assertEquals("account-model",connection.selectedModel());
        assertThrows(AiException.class,()->connection.selectModel("not-available"));
        connection.selectModel("account-model"); assertEquals("account-model",store.selected().model());
    }
}
