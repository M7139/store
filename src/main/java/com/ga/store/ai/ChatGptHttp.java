package com.ga.store.ai;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;

@Component
@Profile("dev")
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class ChatGptHttp {
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final JsonMapper json = JsonMapper.builder().build();

    public JsonNode form(String url,Map<String,String> parameters) {
        String body = parameters.entrySet().stream().map(entry -> encode(entry.getKey()) + "=" + encode(entry.getValue())).collect(Collectors.joining("&"));
        String raw = send(HttpRequest.newBuilder(URI.create(url)).header("Content-Type","application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build()).body();
        return raw.isBlank() ? json.createObjectNode() : parse(raw);
    }
    public JsonNode get(String url,String token) {
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(url)).GET();
        if (token != null) request.header("Authorization","Bearer " + token);
        return parse(send(request.build()).body());
    }
    public String generate(String token,String model,String instructions,String input) {
        String body = json.writeValueAsString(Map.of("model",model,"instructions",instructions,
                "input",java.util.List.of(Map.of("role","user","content",input)),"store",false,"stream",true));
        String stream = send(HttpRequest.newBuilder(URI.create("https://api.openai.com/v1/responses"))
                .header("Authorization","Bearer " + token).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body)).build()).body();
        return parseCompletedStream(stream);
    }
    public String parseCompletedStream(String stream) {
        if (stream.length() > 2_000_000) throw new AiException(502,"invalid_response","The AI response was too large. Try a shorter request.");
        StringBuilder output = new StringBuilder(); boolean completed = false;
        for (String block : stream.replace("\r\n","\n").split("\n\n")) {
            String data = block.lines().filter(line -> line.startsWith("data:")).map(line -> line.substring(5).stripLeading()).collect(Collectors.joining("\n"));
            if (data.isBlank() || data.equals("[DONE]")) continue;
            JsonNode event = parse(data); String type = event.path("type").asText();
            if (type.equals("response.output_text.delta")) output.append(event.path("delta").asText());
            if (type.equals("response.completed")) completed = true;
            if (type.equals("response.failed") || type.equals("response.incomplete") || type.equals("error")) {
                String code = event.path("response").path("error").path("code").asText("");
                if (code.isBlank()) code = event.path("code").asText("");
                if (code.contains("usage") || code.contains("limit")) throw new AiException(429,"plan_limit","ChatGPT plan usage is unavailable or at its limit. Open Manage usage to review it.");
                throw new AiException(502,"incomplete_response","ChatGPT did not complete the draft. Please try again.");
            }
        }
        if (!completed || output.isEmpty()) throw new AiException(502,"incomplete_response","ChatGPT's response was interrupted. Please try again.");
        return output.toString();
    }
    public JsonNode parse(String raw) {
        try { return json.readTree(raw); }
        catch (RuntimeException exception) { throw new AiException(502,"invalid_response","The AI service returned an unreadable response. Please retry."); }
    }
    private HttpResponse<String> send(HttpRequest request) {
        HttpResponse<String> response;
        try {
            response = client.sendAsync(request,HttpResponse.BodyHandlers.ofString()).orTimeout(90,TimeUnit.SECONDS).join();
        } catch (RuntimeException exception) { throw new AiException(503,"provider_unavailable","ChatGPT could not be reached. Please try again shortly."); }
        if (response.statusCode() >= 400) {
            if (response.statusCode() == 401) throw new AiException(409,"reconnect","Your ChatGPT connection needs to be renewed. Reconnect in AI settings.");
            if (response.statusCode() == 429) throw new AiException(429,"plan_limit","ChatGPT's usage limit was reached. Open Manage usage to review your allowance.");
            if (response.statusCode() == 400 || response.statusCode() == 403) throw new AiException(403,"plan_unavailable","ChatGPT did not authorize this request. Check plan permission or reconnect the account.");
            throw new AiException(503,"provider_unavailable","ChatGPT is temporarily unavailable. Please try again later.");
        }
        return response;
    }
    public static String encode(String value) { return URLEncoder.encode(value,StandardCharsets.UTF_8); }
}
