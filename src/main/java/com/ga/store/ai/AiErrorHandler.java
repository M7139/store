package com.ga.store.ai;

import org.springframework.core.annotation.Order;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

@Order(-10)
@RestControllerAdvice(assignableTypes={AiController.class,AiOAuthController.class})
public class AiErrorHandler {
    @ExceptionHandler(AiException.class)
    public ResponseEntity<Map<String,String>> error(AiException exception) {
        return ResponseEntity.status(exception.status()).body(Map.of("code",exception.code(),"message",exception.getMessage()));
    }
}
