package com.example.CodeForge.AiServices.service;

import com.example.CodeForge.AiServices.config.Agent;
import com.example.CodeForge.AiServices.config.AgentModel;
import com.example.CodeForge.AiServices.config.AgentTools;
import com.example.CodeForge.AiServices.config.AiConfig;
import com.example.CodeForge.AiServices.dto.UserAiChat;
import com.example.CodeForge.AiServices.model.Chat;
import com.example.CodeForge.AiServices.model.Message;
import com.example.CodeForge.AiServices.repo.ChatRepository;
import com.example.CodeForge.AiServices.repo.MessageRepository;
import com.example.CodeForge.models.Project;
import com.example.CodeForge.service.FileService;
import com.example.CodeForge.service.ProjectService;
import dev.langchain4j.data.message.AiMessage;
import dev.langchain4j.data.message.ChatMessage;
import dev.langchain4j.data.message.UserMessage;
import dev.langchain4j.memory.chat.MessageWindowChatMemory;
import dev.langchain4j.model.chat.ChatModel;
import dev.langchain4j.model.chat.request.ChatRequest;
import dev.langchain4j.model.chat.response.ChatResponse;
import dev.langchain4j.service.AiServices;
import dev.langchain4j.service.tool.ToolArgumentsErrorHandler;
import dev.langchain4j.service.tool.ToolExecutionErrorHandler;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentCaptor.forClass;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiAgentServiceTest {
    @Mock
    private AiConfig aiConfig;

    @Mock
    private FileService fileService;

    @Mock
    private ProjectService projectService;

    @Mock
    private ChatRepository chatRepository;

    @Mock
    private MessageRepository messageRepository;

    @Test
    void rejectsUnownedProjectBeforeCreatingProviderModel() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UserAiChat request = new UserAiChat(
                "openai",
                AgentModel.OPENAI_FAST,
                projectId,
                UUID.randomUUID(),
                "test-key",
                "Hello"
        );
        when(projectService.getOwned(projectId, userId))
                .thenThrow(new ResponseStatusException(HttpStatus.NOT_FOUND));

        AiAgentService service = new AiAgentService(
                aiConfig, fileService, projectService, chatRepository, messageRepository
        );

        assertThrows(ResponseStatusException.class, () -> service.chat(request, userId));
        verify(projectService).getOwned(projectId, userId);
        verify(aiConfig, never()).chooseAgent(request.getAgentName(), request.getModelId(), request.getUserApiKey());
    }

    @Test
    void buildsLangChainAgentWithSessionMemory() {
        Agent agent = AiServices.builder(Agent.class)
                .chatModel(mock(ChatModel.class))
                .chatMemoryProvider(memoryId -> MessageWindowChatMemory.builder()
                        .id(memoryId)
                        .maxMessages(15)
                        .build())
                .tools(new AgentTools(fileService, UUID.randomUUID(), UUID.randomUUID()))
                .toolArgumentsErrorHandler(ToolArgumentsErrorHandler.sendExceptionMessageToLlm())
                .toolExecutionErrorHandler(ToolExecutionErrorHandler
                        .sendGenericMessageToLlmUnlessVisibleToLlm(
                                "The project file operation failed. Do not claim it succeeded."
                        ))
                .build();

        assertNotNull(agent);
    }

    @Test
    void reloadsDatabaseHistoryAndPersistsBothSidesOfTheTurn() {
        UUID userId = UUID.randomUUID();
        UUID projectId = UUID.randomUUID();
        UUID sessionId = UUID.randomUUID();
        UserAiChat request = new UserAiChat(
                "openai",
                AgentModel.OPENAI_FAST,
                projectId,
                sessionId,
                "test-key",
                "new question"
        );
        Chat chat = new Chat();
        chat.setChatId("stored-chat");
        chat.setUserId(userId.toString());
        chat.setProjectId(projectId.toString());
        chat.setSessionId(sessionId);
        Message priorUser = createMessage(chat, 1L, userId.toString(), Message.USER, "old question");
        Message priorAssistant = createMessage(chat, 2L, Message.ASSISTANT, Message.ASSISTANT, "old answer");
        AtomicReference<ChatRequest> observedRequest = new AtomicReference<>();
        when(projectService.getOwned(projectId, userId)).thenReturn(new Project());
        when(aiConfig.chooseAgent("openai", AgentModel.OPENAI_FAST, "test-key")).thenReturn(
                new ChatModel() {
                    @Override
                    public ChatResponse doChat(ChatRequest chatRequest) {
                        observedRequest.set(chatRequest);
                        return ChatResponse.builder().aiMessage(AiMessage.from("new answer")).build();
                    }
                }
        );
        when(chatRepository.findBySessionIdAndUserIdAndProjectId(
                sessionId,
                userId.toString(),
                projectId.toString()
        )).thenReturn(Optional.of(chat));
        when(messageRepository.findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
                "stored-chat",
                Message.USER
        )).thenReturn(List.of(priorUser));
        when(messageRepository.findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
                "stored-chat",
                Message.ASSISTANT
        )).thenReturn(List.of(priorAssistant));

        AiAgentService service = new AiAgentService(
                aiConfig, fileService, projectService, chatRepository, messageRepository
        );

        assertEquals("new answer", service.chat(request, userId));

        List<ChatMessage> modelInput = observedRequest.get().messages();
        assertTrue(modelInput.stream().anyMatch(message ->
                message instanceof UserMessage userMessage && userMessage.singleText().equals("old question")));
        assertTrue(modelInput.stream().anyMatch(message ->
                message instanceof AiMessage aiMessage && aiMessage.text().equals("old answer")));
        assertTrue(modelInput.stream().anyMatch(message ->
                message instanceof UserMessage userMessage && userMessage.singleText().equals("new question")));

        var savedMessages = forClass(Message.class);
        verify(messageRepository, times(2)).save(savedMessages.capture());
        assertEquals(Message.USER, savedMessages.getAllValues().get(0).getSenderType());
        assertEquals("new question", savedMessages.getAllValues().get(0).getContent());
        assertEquals(Message.ASSISTANT, savedMessages.getAllValues().get(1).getSenderType());
        assertEquals("new answer", savedMessages.getAllValues().get(1).getContent());
    }

    private Message createMessage(Chat chat, Long messageId, String senderId, String senderType, String content) {
        Message message = new Message();
        message.setMessageId(messageId);
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setSenderType(senderType);
        message.setContent(content);
        return message;
    }
}
