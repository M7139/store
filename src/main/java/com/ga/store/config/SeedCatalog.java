package com.ga.store.config;

import org.springframework.core.io.ClassPathResource;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** The single catalog definition shared by development seeding and the explicit reset script. */
public record SeedCatalog(List<CategorySeed> categories) {
    public record CategorySeed(String name, String description, List<ProductSeed> products) {}
    public record ProductSeed(String slug, String name, String description, BigDecimal price, int stockQuantity) {
        public String imageFilename() { return "sedar-" + slug + ".png"; }
        public String imageUrl() { return "/uploads/products/" + imageFilename(); }
    }

    public static SeedCatalog load() {
        try (var input = new ClassPathResource("seed/catalog.json").getInputStream()) {
            SeedCatalog catalog = JsonMapper.builder().build().readValue(input, SeedCatalog.class);
            catalog.validate();
            return catalog;
        } catch (IOException exception) {
            throw new IllegalStateException("Could not load the Sedar Soaps seed catalog", exception);
        }
    }

    public void validate() {
        if (categories == null || categories.isEmpty()) throw new IllegalStateException("Seed categories are required");
        Set<String> names = new HashSet<>();
        Set<String> slugs = new HashSet<>();
        Set<String> categoryNames = new HashSet<>();
        for (CategorySeed category : categories) {
            if (category.name() == null || category.name().isBlank()
                    || !categoryNames.add(category.name().toLowerCase(java.util.Locale.ROOT))
                    || category.products() == null || category.products().size() < 3 || category.products().size() > 5) {
                throw new IllegalStateException("Each unique seed category must contain 3 to 5 products");
            }
            for (ProductSeed product : category.products()) {
                if (product.slug() == null || !product.slug().matches("[a-z0-9]+(?:-[a-z0-9]+)*")
                        || !slugs.add(product.slug()) || product.name() == null || product.name().isBlank()
                        || !names.add(product.name().toLowerCase(java.util.Locale.ROOT))
                        || product.price() == null || product.price().signum() <= 0 || product.stockQuantity() < 0) {
                    throw new IllegalStateException("Seed products need unique safe slugs, names, positive prices, and nonnegative stock");
                }
            }
        }
    }
}
