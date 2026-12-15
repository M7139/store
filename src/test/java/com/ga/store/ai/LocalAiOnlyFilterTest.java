package com.ga.store.ai;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.junit.jupiter.api.Assertions.*;

class LocalAiOnlyFilterTest {
    @Test void acceptsLoopbackDemoOriginButRejectsExternalOriginsAndRebindingHosts() throws Exception {
        for(String origin:new String[]{"http://127.0.0.1:5173","https://attacker.invalid","null"}) {
            var request=new MockHttpServletRequest(); request.setRequestURI("/api/ai/status");
            request.setServerName("localhost"); request.setRemoteAddr("127.0.0.1"); request.addHeader("Origin",origin);
            var response=new MockHttpServletResponse(); boolean[] reached={false};
            new LocalAiOnlyFilter().doFilter(request,response,(req,res)->reached[0]=true);
            assertEquals(origin.equals("http://127.0.0.1:5173"),reached[0]);
        }
        var request=new MockHttpServletRequest(); request.setRequestURI("/api/ai/status");
        request.setServerName("attacker.invalid"); request.setRemoteAddr("127.0.0.1");
        var response=new MockHttpServletResponse();
        new LocalAiOnlyFilter().doFilter(request,response,(req,res)->fail("Rebinding host must be blocked"));
        assertEquals(403,response.getStatus());
    }
    @Test void doesNotChangeOrdinaryStoreApiRequests() throws Exception {
        var request=new MockHttpServletRequest(); request.setRequestURI("/api/products"); request.setRemoteAddr("192.0.2.1");
        boolean[] reached={false};
        new LocalAiOnlyFilter().doFilter(request,new MockHttpServletResponse(),(req,res)->reached[0]=true);
        assertTrue(reached[0]);
    }
}
