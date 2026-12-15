package com.ga.store.repository;

import com.ga.store.model.Product;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ProductRepository
        extends JpaRepository<Product, Long> {

    Optional<Product> findByNameIgnoreCase(
            String name
    );

    boolean existsByNameIgnoreCase(
            String name
    );

    List<Product> findByCategoryId(
            Long categoryId
    );

    boolean existsByCategoryId(
            Long categoryId
    );

    List<Product> findByActiveTrue();

    @Query("SELECT p FROM Product p JOIN FETCH p.category WHERE p.active = true AND p.stockQuantity > 0 AND p.category.active = true ORDER BY p.name")
    List<Product> findAvailableForAi();

    List<Product> findByCategoryIdAndActiveTrue(
            Long categoryId
    );

    Optional<Product> findByIdAndActiveTrue(
            Long id
    );

    @Query("""
            SELECT p
            FROM Product p
            WHERE p.active = true
            AND LOWER(p.name) LIKE :searchPattern
            AND (
                :categoryId IS NULL
                OR p.category.id = :categoryId
            )
            """)
    Page<Product> searchActiveProducts(
            @Param("searchPattern") String searchPattern,
            @Param("categoryId") Long categoryId,
            Pageable pageable
    );

    // protection against overselling

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "SELECT p FROM Product p WHERE p.id = :id"
    )
    Optional<Product> findByIdForUpdate(
            @Param("id") Long id
    );
}
