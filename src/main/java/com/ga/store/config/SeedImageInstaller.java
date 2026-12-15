package com.ga.store.config;

import org.springframework.context.annotation.Profile;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Copies versioned demo photos into the existing upload handler's directory. No network calls. */
@Component
@Profile("dev")
public class SeedImageInstaller {
    private final Path destination;

    public SeedImageInstaller() { this(Path.of("uploads", "products")); }
    SeedImageInstaller(Path destination) { this.destination = destination.toAbsolutePath().normalize(); }

    public void install(SeedCatalog catalog) {
        try {
            for (var category : catalog.categories()) {
                for (var product : category.products()) {
                    if (!new ClassPathResource("seed/images/" + product.imageFilename()).exists()) {
                        throw new IllegalStateException("Missing seed photo: " + product.imageFilename());
                    }
                }
            }
            Files.createDirectories(destination);
            for (var category : catalog.categories()) {
                for (var product : category.products()) {
                    Path target = destination.resolve(product.imageFilename()).normalize();
                    if (!target.getParent().equals(destination)) throw new IllegalStateException("Invalid seed image path");
                    if (Files.exists(target)) continue;
                    try (var input = new ClassPathResource("seed/images/" + product.imageFilename()).getInputStream()) {
                        Files.copy(input, target);
                    }
                }
            }
        } catch (IOException exception) {
            throw new IllegalStateException("Could not install the Sedar Soaps seed photos", exception);
        }
    }
}
