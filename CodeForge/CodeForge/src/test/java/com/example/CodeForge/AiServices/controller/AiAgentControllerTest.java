package com.example.CodeForge.AiServices.controller;

import com.example.CodeForge.AiServices.dto.UserAiChat;
import com.example.CodeForge.AiServices.service.AiAgentService;
import com.example.CodeForge.AiServices.config.AgentModel;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.security.Principal;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiAgentControllerTest {
    @Mock
    private AiAgentService aiAgentService;

    @Test
    void usesAuthenticatedPrincipalRatherThanRequestSessionAsUserId() {
        UUID userId = UUID.randomUUID();
        UserAiChat request = new UserAiChat(
                "openai",
                AgentModel.OPENAI_FAST,
                UUID.randomUUID(),
                UUID.randomUUID(),
                "test-key",
                "Hello"
        );
        Principal principal = () -> userId.toString();
        when(aiAgentService.chat(request, userId)).thenReturn("Hi");

        AiAgentController controller = new AiAgentController(aiAgentService);

        assertEquals("Hi", controller.chat(request, principal));
        verify(aiAgentService).chat(request, userId);
    }
}
