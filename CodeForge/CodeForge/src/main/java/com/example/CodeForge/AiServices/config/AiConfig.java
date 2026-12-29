package com.example.CodeForge.AiServices.config;

import dev.langchain4j.model.anthropic.AnthropicChatModel;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.googleai.GoogleAiGeminiChatModel;
import dev.langchain4j.model.ollama.OllamaChatModel;
import dev.langchain4j.model.openai.OpenAiChatModel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.util.Locale;

@Component
public class AiConfig {
    @Value("${app.ai.ollama.base-url:http://localhost:11434}")
    private String ollamaBaseUrl;

    public ChatModel chooseAgent(String agentName, AgentModel selectedModel, String userApiKey) {
        return chooseAgent(agentName, selectedModel == null ? null : selectedModel.getModelId(), null, userApiKey);
    }

    public ChatModel chooseAgent(String agentName, String selectedModel, String userApiKey) {
        return chooseAgent(agentName, selectedModel, null, userApiKey);
    }

    public ChatModel chooseAgent(
            String agentName,
            AgentModel selectedModel,
            String modelName,
            String userApiKey) {
        return chooseAgent(agentName, selectedModel == null ? null : selectedModel.getModelId(), modelName, userApiKey);
    }

    public ChatModel chooseAgent(
            String agentName,
            String selectedModel,
            String modelName,
            String userApiKey) {
        if (agentName == null || agentName.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Agent is required");
        }

        return switch (agentName.trim().toLowerCase(Locale.ROOT)) {
            case "ollama" -> {
                if (modelName == null || modelName.isBlank()) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select an installed Ollama model");
                }
                yield OllamaChatModel.builder()
                        .baseUrl(ollamaBaseUrl)
                        .modelName(modelName.trim())
                        .timeout(Duration.ofMinutes(10))
                        .maxRetries(0)
                        .build();
            }
            case "groq" -> {
                requireApiKey(userApiKey);
                requireModel(selectedModel, "Groq");
                yield OpenAiChatModel.builder()
                        .baseUrl("https://api.groq.com/openai/v1")
                        .apiKey(userApiKey)
                        .modelName(selectedModel.trim())
                        .build();
            }
            case "openai" -> {
                requireApiKey(userApiKey);
                requireModel(selectedModel, "OpenAI");
                yield OpenAiChatModel.builder()
                        .baseUrl("https://api.openai.com/v1")
                        .apiKey(userApiKey)
                        .modelName(selectedModel.trim())
                        .build();
            }
            case "claude", "anthropic" -> {
                requireApiKey(userApiKey);
                requireModel(selectedModel, "Claude");
                yield AnthropicChatModel.builder()
                        .apiKey(userApiKey)
                        .modelName(selectedModel.trim())
                        .maxTokens(4096)
                        .timeout(Duration.ofMinutes(6))
                        .build();
            }
            case "gemini" -> {
                requireApiKey(userApiKey);
                requireModel(selectedModel, "Gemini");
                yield GoogleAiGeminiChatModel.builder()
                        .apiKey(userApiKey)
                        .modelName(selectedModel.trim())
                        .returnThinking(true) // keep the thought signature
                        .sendThinking(true) // send it back with tool results
                        .maxOutputTokens(4096)
                        .timeout(Duration.ofMinutes(6))
                        .build();
            }
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported agent: " + agentName);
        };
    }

    private void requireApiKey(String userApiKey) {
        if (userApiKey == null || userApiKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "API key is required for this provider");
        }
    }

    private void requireModel(String model, String provider) {
        if (model == null || model.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select a " + provider + " model");
        }
    }
}
