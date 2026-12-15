package com.ga.store.config;

import com.ga.store.model.Category;
import com.ga.store.model.Product;
import com.ga.store.model.ProductImage;
import com.ga.store.repository.CategoryRepository;
import com.ga.store.repository.ProductImageRepository;
import com.ga.store.repository.ProductRepository;
import com.ga.store.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.math.BigDecimal;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class DataSeederTest {
    @Test void repeatedStartupDoesNotDuplicateProductsResetStockOrReplaceUploadedImages() {
        UserRepository users = mock(UserRepository.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        ProductRepository products = mock(ProductRepository.class);
        ProductImageRepository images = mock(ProductImageRepository.class);
        PasswordEncoder passwords = mock(PasswordEncoder.class);
        SeedImageInstaller installer = mock(SeedImageInstaller.class);
        Map<String,Category> categoryRows = new HashMap<>();
        Map<String,Product> productRows = new HashMap<>();
        Map<Long,List<ProductImage>> imageRows = new HashMap<>();
        AtomicLong ids = new AtomicLong();
        when(users.existsByEmail(anyString())).thenReturn(true);
        when(categories.findByNameIgnoreCase(anyString())).thenAnswer(call -> Optional.ofNullable(categoryRows.get(call.getArgument(0))));
        when(categories.save(any())).thenAnswer(call -> { Category row = call.getArgument(0); categoryRows.put(row.getName(),row); return row; });
        when(products.findByNameIgnoreCase(anyString())).thenAnswer(call -> Optional.ofNullable(productRows.get(call.getArgument(0))));
        when(products.save(any())).thenAnswer(call -> { Product row = call.getArgument(0); row.setId(ids.incrementAndGet()); productRows.put(row.getName(),row); return row; });
        when(images.findByProductId(anyLong())).thenAnswer(call -> imageRows.getOrDefault(call.getArgument(0),List.of()));
        when(images.save(any())).thenAnswer(call -> { ProductImage row = call.getArgument(0); imageRows.put(row.getProduct().getId(),List.of(row)); return row; });
        DataSeeder seeder = new DataSeeder(users,categories,products,images,passwords,installer);
        seeder.run();
        assertEquals(4,categoryRows.size()); assertEquals(13,productRows.size()); assertEquals(13,imageRows.size());
        Product lavender = productRows.get("Lavender Fields Bar");
        lavender.setStockQuantity(2); lavender.setPrice(new BigDecimal("9.00")); lavender.setActive(false);
        ProductImage uploaded = new ProductImage("/uploads/products/custom.png",true,lavender);
        imageRows.put(lavender.getId(),List.of(uploaded));
        seeder.run();
        assertEquals(13,productRows.size()); assertEquals(13,imageRows.size());
        assertEquals(2,lavender.getStockQuantity()); assertEquals(new BigDecimal("9.00"),lavender.getPrice());
        assertFalse(lavender.isActive()); assertSame(uploaded,imageRows.get(lavender.getId()).get(0));
        verify(products,times(13)).save(any()); verify(images,times(13)).save(any());
        verify(users,never()).save(any()); verifyNoInteractions(passwords);
    }
}
