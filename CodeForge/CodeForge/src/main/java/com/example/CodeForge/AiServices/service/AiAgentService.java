package com.example.CodeForge.AiServices.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.CodeForge.AiServices.config.Agent;
import com.example.CodeForge.AiServices.config.AgentModel;
import com.example.CodeForge.AiServices.config.AgentTools;
import com.example.CodeForge.AiServices.config.AiConfig;
import com.example.CodeForge.AiServices.dto.UserAiChat;
import com.example.CodeForge.AiServices.model.Chat;
import com.example.CodeForge.AiServices.model.Message;
import com.example.CodeForge.AiServices.repo.ChatRepository;
import com.example.CodeForge.AiServices.repo.MessageRepository;
import com.example.CodeForge.service.FileService;
import com.example.CodeForge.service.ProjectService;
import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.data.message.ChatMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.exception.RateLimitException;
import dev.langchain4j.exception.TimeoutException;
import dev.langchain4j.exception.ModelNotFoundException;
import dev.langchain4j.memory.ChatMemory;
import dev.langchain4j.memory.chat.MessageWindowChatMemory;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.service.AiServices;
import dev.langchain4j.service.tool.ToolArgumentsErrorHandler;
import dev.langchain4j.service.tool.ToolExecutionErrorHandler;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

@Service
public class AiAgentService {
    private static final Logger logger = LoggerFactory.getLogger(AiAgentService.class);
    private static final AgentModel GROQ_FALLBACK_MODEL = AgentModel.GROQ_QWEN_3_8_27B;
    private static final int MAX_MESSAGES_PER_ROLE = 5;
    private static final int MAX_MEMORY_MESSAGES = 100;
    private static final HttpClient OLLAMA_HTTP_CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();

    @Value("${app.ai.ollama.base-url:http://localhost:11434}")
    private String ollamaBaseUrl;

    private final AiConfig aiConfig;
    private final FileService fileService;
    private final ProjectService projectService;
    private final ChatRepository chatRepository;
    private final MessageRepository messageRepository;

    public AiAgentService(
            AiConfig aiConfig,
            FileService fileService,
            ProjectService projectService,
            ChatRepository chatRepository,
            MessageRepository messageRepository) {
        this.aiConfig = aiConfig;
        this.fileService = fileService;
        this.projectService = projectService;
        this.chatRepository = chatRepository;
        this.messageRepository = messageRepository;
    }

    public String chat(UserAiChat request, UUID authenticatedUserId) {
        if (request == null || authenticatedUserId == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Chat request and authenticated user are required");
        }

        projectService.getAccessible(request.getProjectId(), authenticatedUserId);
        ChatModel chatModel = aiConfig.chooseAgent(
                request.getAgentName(), request.getModelId(), request.getModelName(), request.getUserApiKey());
        Chat chat = getOrCreateChat(request, authenticatedUserId);
        ChatMemory memory = loadChatMemory(chat);
        messageRepository.save(createMessage(
                chat,
                authenticatedUserId.toString(),
                Message.USER,
                request.getUserMessage()));

        List<ChatMessage> priorMemory = List.copyOf(memory.messages());
        String response;
        try {
            response = buildAgent(chatModel, memory, request.getProjectId(), authenticatedUserId)
                    .chat(chat.getChatId(), request.getUserMessage());
        } catch (RateLimitException rateLimitException) {
            if (!"groq".equalsIgnoreCase(request.getAgentName())
                    || !AgentModel.GROQ.getModelId().equals(request.getModelId())) {
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "The selected provider's rate limit was reached. Wait for it to reset or choose another model.",
                        rateLimitException);
            }

            logger.warn("Groq model {} reached its rate limit; retrying with {}",
                    AgentModel.GROQ.getModelId(), GROQ_FALLBACK_MODEL.getModelId());
            ChatMemory fallbackMemory = createChatMemory(chat.getChatId(), priorMemory);
            ChatModel fallbackModel = aiConfig.chooseAgent(
                    request.getAgentName(),
                    GROQ_FALLBACK_MODEL,
                    request.getUserApiKey());
            try {
                response = buildAgent(fallbackModel, fallbackMemory, request.getProjectId(), authenticatedUserId)
                        .chat(chat.getChatId(), request.getUserMessage());
            } catch (RateLimitException fallbackRateLimit) {
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "Groq's token-per-minute limit was reached, including on its fallback model. Wait for the provider limit to reset or choose another provider.",
                        fallbackRateLimit);
            }
        } catch (ModelNotFoundException modelNotFoundException) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "The selected model is no longer available from the provider. Refresh the model list and select a current model.",
                    modelNotFoundException);
        } catch (TimeoutException timeoutException) {
            if (!"ollama".equalsIgnoreCase(request.getAgentName()))
                throw timeoutException;
            throw new ResponseStatusException(
                    HttpStatus.GATEWAY_TIMEOUT,
                    "Ollama did not respond in time. Check that the model is loaded and your machine has enough memory, then try again.",
                    timeoutException);
        }
        if (response == null || response.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "The selected model did not return a final text response. Try again or select another Ollama model.");
        }
        messageRepository.save(createMessage(chat, Message.ASSISTANT, Message.ASSISTANT, response));
        return response;
    }

    public List<String> listOllamaModels() {
        String baseUrl = ollamaBaseUrl == null || ollamaBaseUrl.isBlank()
                ? "http://localhost:11434"
                : ollamaBaseUrl.replaceAll("/+$", "");
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(baseUrl + "/api/tags"))
                .timeout(Duration.ofSeconds(8))
                .GET()
                .build();
        try {
            HttpResponse<String> response = OLLAMA_HTTP_CLIENT.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_GATEWAY,
                        "Ollama model discovery failed with HTTP " + response.statusCode());
            }
            JsonNode models = OBJECT_MAPPER.readTree(response.body()).path("models");
            List<String> names = new ArrayList<>();
            if (models.isArray()) {
                for (JsonNode model : models) {
                    String name = model.path("name").asText("").trim();
                    if (!name.isEmpty())
                        names.add(name);
                }
            }
            return names;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Ollama model discovery was interrupted");
        } catch (java.io.IOException | IllegalArgumentException exception) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Could not connect to Ollama at " + baseUrl + ". Start Ollama and try again.");
        }
    }

    public List<String> listProviderModels(String provider, String apiKey) {
        if (provider == null || provider.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Provider is required");
        }
        String normalizedProvider = provider.trim().toLowerCase(java.util.Locale.ROOT);
        if (!List.of("openai", "groq", "claude", "anthropic", "gemini").contains(normalizedProvider)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported API-key provider");
        }
        if (apiKey == null || apiKey.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter an API key to discover available models");
        }

        String endpoint = switch (normalizedProvider) {
            case "openai" -> "https://api.openai.com/v1/models";
            case "groq" -> "https://api.groq.com/openai/v1/models";
            case "claude", "anthropic" -> "https://api.anthropic.com/v1/models?limit=100";
            case "gemini" -> "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100";
            default -> throw new IllegalStateException("Provider validation was bypassed");
        };

        HttpRequest.Builder requestBuilder = HttpRequest.newBuilder()
                .uri(URI.create(endpoint))
                .timeout(Duration.ofSeconds(12))
                .GET();
        switch (normalizedProvider) {
            case "openai", "groq" -> requestBuilder.header("Authorization", "Bearer " + apiKey.trim());
            case "claude", "anthropic" -> requestBuilder
                    .header("x-api-key", apiKey.trim())
                    .header("anthropic-version", "2023-06-01");
            case "gemini" -> requestBuilder.header("x-goog-api-key", apiKey.trim());
            default -> throw new IllegalStateException("Provider validation was bypassed");
        }

        try {
            HttpResponse<String> response = OLLAMA_HTTP_CLIENT.send(
                    requestBuilder.build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_GATEWAY,
                        "Model discovery for " + normalizedProvider + " failed with HTTP " + response.statusCode());
            }

            JsonNode root = OBJECT_MAPPER.readTree(response.body());
            JsonNode data = root.path("data");
            boolean gemini = normalizedProvider.equals("gemini");
            if (gemini)
                data = root.path("models");
            List<String> names = new ArrayList<>();
            if (data.isArray()) {
                for (JsonNode model : data) {
                    if (gemini && !supportsGenerateContent(model))
                        continue;
                    if (!gemini && "retired".equalsIgnoreCase(model.path("lifecycle").asText()))
                        continue;
                    String name = model.path(gemini ? "name" : "id").asText("").trim();
                    if (gemini && name.startsWith("models/"))
                        name = name.substring("models/".length());
                    if (gemini && "gemini-2.5-flash".equalsIgnoreCase(name))
                        continue;
                    if (!name.isEmpty() && !names.contains(name))
                        names.add(name);
                }
            }
            return names;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Model discovery was interrupted");
        } catch (java.io.IOException | IllegalArgumentException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Could not read the provider model list");
        }
    }

    private boolean supportsGenerateContent(JsonNode model) {
        JsonNode methods = model.path("supportedGenerationMethods");
        if (!methods.isArray())
            return false;
        for (JsonNode method : methods) {
            if ("generateContent".equals(method.asText()))
                return true;
        }
        return false;
    }

    private Agent buildAgent(ChatModel chatModel, ChatMemory memory, UUID projectId, UUID authenticatedUserId) {
        return AiServices.builder(Agent.class)
                .chatModel(chatModel)
                .chatMemoryProvider(id -> memory)
                .tools(new AgentTools(fileService, projectId, authenticatedUserId))
                .toolArgumentsErrorHandler(ToolArgumentsErrorHandler.sendExceptionMessageToLlm())
                .toolExecutionErrorHandler(ToolExecutionErrorHandler
                        .sendGenericMessageToLlmUnlessVisibleToLlm(
                                "The project file operation failed. Do not claim it succeeded."))
                .build();
    }

    private ChatMemory createChatMemory(String chatId, List<ChatMessage> history) {
        ChatMemory memory = MessageWindowChatMemory.builder()
                .id(chatId)
                .maxMessages(MAX_MEMORY_MESSAGES)
                .build();
        memory.set(history);
        return memory;
    }

    private Chat getOrCreateChat(UserAiChat request, UUID authenticatedUserId) {
        return chatRepository.findBySessionIdAndUserIdAndProjectId(
                request.getSessionId(),
                authenticatedUserId.toString(),
                request.getProjectId().toString()).orElseGet(() -> {
                    Chat chat = new Chat();
                    chat.setSessionId(request.getSessionId());
                    chat.setUserId(authenticatedUserId.toString());
                    chat.setProjectId(request.getProjectId().toString());
                    return chatRepository.save(chat);
                });
    }

    private ChatMemory loadChatMemory(Chat chat) {
        List<Message> history = new ArrayList<>();
        history.addAll(messageRepository.findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
                chat.getChatId(),
                Message.USER));
        history.addAll(messageRepository.findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
                chat.getChatId(),
                Message.ASSISTANT));
        history.sort(Comparator.comparing(Message::getCreatedAt).thenComparing(Message::getMessageId));

        return createChatMemory(chat.getChatId(), history.stream().map(this::toChatMessage).toList());
    }

    private ChatMessage toChatMessage(Message message) {
        return switch (message.getSenderType()) {
            case Message.USER -> UserMessage.from(message.getContent());
            case Message.ASSISTANT -> AiMessage.from(message.getContent());
            default -> throw new IllegalStateException("Unsupported chat message sender: " + message.getSenderType());
        };
    }

    private Message createMessage(Chat chat, String senderId, String senderType, String content) {
        Message message = new Message();
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setSenderType(senderType);
        message.setContent(content);
        return message;
    }
}
