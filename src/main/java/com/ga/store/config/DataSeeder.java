package com.ga.store.config;

import com.ga.store.enums.UserRole;
import com.ga.store.model.Category;
import com.ga.store.model.Product;
import com.ga.store.model.ProductImage;
import com.ga.store.model.User;
import com.ga.store.repository.CategoryRepository;
import com.ga.store.repository.ProductImageRepository;
import com.ga.store.repository.ProductRepository;
import com.ga.store.repository.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Adds missing development fixtures; never resets stock, users, or an existing catalog. */
@Component
@Profile("dev")
@ConditionalOnProperty(name = "app.seed.enabled", havingValue = "true", matchIfMissing = true)
public class DataSeeder implements CommandLineRunner {
    private final UserRepository users;
    private final CategoryRepository categories;
    private final ProductRepository products;
    private final ProductImageRepository images;
    private final PasswordEncoder passwords;
    private final SeedImageInstaller imageInstaller;

    public DataSeeder(UserRepository users, CategoryRepository categories, ProductRepository products,
                      ProductImageRepository images, PasswordEncoder passwords, SeedImageInstaller imageInstaller) {
        this.users = users;
        this.categories = categories;
        this.products = products;
        this.images = images;
        this.passwords = passwords;
        this.imageInstaller = imageInstaller;
    }

    @Override
    @Transactional
    public void run(String... args) {
        SeedCatalog catalog = SeedCatalog.load();
        imageInstaller.install(catalog);
        seedUser("Sedar", "Admin", "admin@sedar.com", "Admin123!", UserRole.ADMIN);
        seedUser("Demo", "Customer", "customer@sedar.com", "Customer123!", UserRole.CUSTOMER);
        for (SeedCatalog.CategorySeed categorySeed : catalog.categories()) {
            Category category = categories.findByNameIgnoreCase(categorySeed.name()).orElseGet(() ->
                    categories.save(new Category(categorySeed.name(), categorySeed.description())));
            for (SeedCatalog.ProductSeed seed : categorySeed.products()) {
                Product product = products.findByNameIgnoreCase(seed.name()).orElseGet(() -> products.save(
                        new Product(seed.name(), seed.description(), seed.price(), seed.stockQuantity(), category)));
                if (images.findByProductId(product.getId()).isEmpty()) {
                    images.save(new ProductImage(seed.imageUrl(), true, product));
                }
            }
        }
    }

    private void seedUser(String first, String last, String email, String password, UserRole role) {
        if (users.existsByEmail(email)) return;
        User user = new User(first, last, email, passwords.encode(password));
        user.setRole(role);
        user.setVerified(true);
        users.save(user);
    }
}
