package com.ga.store.ai;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class ChatGptHttpTest {
    private final ChatGptHttp http=new ChatGptHttp();
    @Test void acceptsOnlyCompletedStreamsAndJoinsTextDeltas() {
        String stream="data: {\"type\":\"response.output_text.delta\",\"delta\":\"Hello\"}\r\n\r\n"
                +"data: {\"type\":\"response.output_text.delta\",\"delta\":\" world\"}\n\n"
                +"data: {\"type\":\"response.completed\"}\n\ndata: [DONE]\n\n";
        assertEquals("Hello world",http.parseCompletedStream(stream));
        assertThrows(AiException.class,()->http.parseCompletedStream("data: {\"type\":\"response.output_text.delta\",\"delta\":\"Partial\"}\n\n"));
    }
    @Test void reportsUsageFailureAfterTextWithoutReturningAPartialDraft() {
        String stream="data: {\"type\":\"response.output_text.delta\",\"delta\":\"Partial\"}\n\n"
                +"data: {\"type\":\"response.failed\",\"response\":{\"error\":{\"code\":\"subscription_sharing_usage_limit_exceeded\"}}}\n\n";
        AiException error=assertThrows(AiException.class,()->http.parseCompletedStream(stream));
        assertEquals(429,error.status()); assertEquals("plan_limit",error.code());
    }
    @Test void rejectsIncompleteMalformedAndEmptyResponses() {
        assertThrows(AiException.class,()->http.parseCompletedStream("data: {\"type\":\"response.incomplete\"}\n\n"));
        assertThrows(AiException.class,()->http.parseCompletedStream("data: not-json\n\n"));
        assertThrows(AiException.class,()->http.parseCompletedStream("data: {\"type\":\"response.completed\"}\n\n"));
    }
}
