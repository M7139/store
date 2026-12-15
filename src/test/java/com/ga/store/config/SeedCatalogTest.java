package com.ga.store.config;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.ClassPathResource;

import javax.imageio.ImageIO;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class SeedCatalogTest {
    @TempDir Path directory;

    @Test void everyCatalogProductHasItsOwnReadableBundledPhoto() throws Exception {
        SeedCatalog catalog = SeedCatalog.load();
        assertEquals(4,catalog.categories().size());
        assertEquals(13,catalog.categories().stream().mapToInt(category -> category.products().size()).sum());
        for (var category : catalog.categories()) for (var product : category.products()) {
            try (var input = new ClassPathResource("seed/images/" + product.imageFilename()).getInputStream()) {
                var photo = ImageIO.read(input);
                assertNotNull(photo,product.name());
                assertTrue(photo.getWidth() >= 512,product.name());
                assertTrue(photo.getHeight() >= 512,product.name());
            }
        }
    }

    @Test void photoInstallationRestoresMissingFilesWithoutOverwritingExistingUploads() throws Exception {
        SeedCatalog catalog = SeedCatalog.load();
        SeedImageInstaller installer = new SeedImageInstaller(directory);
        installer.install(catalog);
        Path existing = directory.resolve("sedar-lavender-fields-bar.png");
        Files.writeString(existing,"existing administrator content");
        installer.install(catalog);
        assertEquals("existing administrator content",Files.readString(existing));
        try (var files = Files.list(directory)) { assertEquals(13,files.count()); }
    }

    @Test void unsafeOrDuplicateProductIdentifiersAreRejectedBeforeImageWrites() {
        var invalid = new SeedCatalog.ProductSeed("../escape","Bad product","",BigDecimal.ONE,1);
        var category = new SeedCatalog.CategorySeed("Test","",List.of(invalid,invalid,invalid));
        assertThrows(IllegalStateException.class,() -> new SeedCatalog(List.of(category)).validate());
    }
}
