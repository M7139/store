package com.ga.store.ai;

import com.ga.store.model.Category;
import com.ga.store.model.Product;
import com.ga.store.repository.CategoryRepository;
import com.ga.store.repository.ProductImageRepository;
import com.ga.store.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AiServiceTest {
    private ChatGptConnection connection;
    private ChatGptHttp http;
    private ProductRepository products;
    private CategoryRepository categories;
    private AiService service;
    private Category category;
    private Product lavender;
    private Product gift;
    @BeforeEach void setup() {
        connection=mock(ChatGptConnection.class); http=mock(ChatGptHttp.class);
        products=mock(ProductRepository.class); categories=mock(CategoryRepository.class);
        var images=mock(ProductImageRepository.class);
        service=new AiService(connection,http,products,images);
        when(connection.inferenceContext()).thenReturn(new ChatGptConnection.InferenceContext("fixture-token","eligible-model"));
        when(http.parse(anyString())).thenAnswer(call->JsonMapper.builder().build().readTree((String)call.getArgument(0)));
        category=mock(Category.class); when(category.getId()).thenReturn(1L); when(category.getName()).thenReturn("Bar Soap"); when(category.isActive()).thenReturn(true);
        lavender=new Product("Lavender Bar","Floral lavender scent",new BigDecimal("2.75"),8,category); lavender.setId(1L);
        gift=new Product("Gift Box","A soap selection",new BigDecimal("14.00"),3,category); gift.setId(2L);
        when(products.findAvailableForAi()).thenReturn(List.of(lavender,gift));
        when(images.findByProductIdAndPrimaryImageTrue(anyLong())).thenReturn(Optional.empty());
        when(categories.findAll()).thenReturn(List.of(category));
    }
    @Test void appliesNaturalLanguageBudgetAndReturnsServerPrices() {
        when(http.generate(anyString(),anyString(),anyString(),anyString())).thenReturn("{\"summary\":\"A floral favorite.\",\"recommendations\":[{\"productId\":1,\"reason\":\"Lavender scent within your budget.\"}]}");
        var result=service.find("customer","A floral soap under 5 BHD",null,null);
        assertEquals(1,result.recommendations().size()); assertEquals(new BigDecimal("2.75"),result.recommendations().get(0).product().price());
        var input=org.mockito.ArgumentCaptor.forClass(String.class); verify(http).generate(eq("fixture-token"),eq("eligible-model"),anyString(),input.capture());
        assertFalse(input.getValue().contains("Gift Box"));
    }
    @Test void rejectsInventedOutOfBudgetOrDuplicateProducts() {
        for(String picks:List.of("[{\"productId\":999,\"reason\":\"Invented.\"}]","[{\"productId\":2,\"reason\":\"Too expensive.\"}]","[{\"productId\":1,\"reason\":\"One.\"},{\"productId\":1,\"reason\":\"Again.\"}]")) {
            when(http.generate(anyString(),anyString(),anyString(),anyString())).thenReturn("{\"summary\":\"Choices.\",\"recommendations\":"+picks+"}");
            assertThrows(AiException.class,()->service.find("customer","Soap",new BigDecimal("5"),null));
        }
    }
    @Test void removesAProductThatSellsOutWhileAiIsWorking() {
        when(products.findAvailableForAi()).thenReturn(List.of(lavender),List.of());
        when(http.generate(anyString(),anyString(),anyString(),anyString())).thenReturn("{\"summary\":\"Lavender.\",\"recommendations\":[{\"productId\":1,\"reason\":\"Floral.\"}]}");
        assertTrue(service.find("customer","Soap",null,null).recommendations().isEmpty());
    }
    @Test void noMatchesDoesNotConsumeModelInference() {
        assertTrue(service.find("customer","Soap",new BigDecimal("0.50"),null).recommendations().isEmpty());
        verify(http,never()).generate(anyString(),anyString(),anyString(),anyString());
    }
}
