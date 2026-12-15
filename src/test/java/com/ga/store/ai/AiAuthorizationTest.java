package com.ga.store.ai;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ContextConfiguration;
import org.springframework.test.context.junit.jupiter.SpringExtension;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(SpringExtension.class)
@ContextConfiguration(classes=AiAuthorizationTest.Config.class)
class AiAuthorizationTest {
    @Autowired AiController controller;
    @Autowired AiService service;
    @Autowired ChatGptConnection connection;
    @Configuration @EnableMethodSecurity static class Config {
        @Bean ChatGptConnection connection() { return mock(ChatGptConnection.class); }
        @Bean AiService service() { return mock(AiService.class); }
        @Bean AiController controller(ChatGptConnection connection,AiService service) { return new AiController(connection,service); }
    }
    @Test @WithMockUser(roles="CUSTOMER") void customerCannotReadAdminConnection() {
        assertThrows(AccessDeniedException.class,()->controller.connection());
        verifyNoInteractions(service);
    }
    @Test @WithMockUser(roles="ADMIN") void administratorCanManageFinderConnection() {
        assertDoesNotThrow(()->controller.connection());
        verify(connection).status();
    }
}
