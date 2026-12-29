package com.example.CodeForge.AiServices.controller;

import com.example.CodeForge.AiServices.dto.UserAiChat;
import com.example.CodeForge.AiServices.service.AiAgentService;
import com.example.CodeForge.config.PrincipalUserId;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestHeader;

import java.security.Principal;
import java.util.List;

@RestController
public class AiAgentController {

    private final AiAgentService aiAgentService;

    public AiAgentController(AiAgentService aiAgentService) {
        this.aiAgentService = aiAgentService;
    }

    @PostMapping("/api/ai/chat")
    public String chat(@Valid @RequestBody UserAiChat userAiChat, Principal principal) {
        return aiAgentService.chat(userAiChat, PrincipalUserId.resolve(principal));
    }

    @GetMapping("/api/ai/ollama/models")
    public List<String> ollamaModels() {
        return aiAgentService.listOllamaModels();
    }

    @GetMapping("/api/ai/models")
    public List<String> providerModels(
            @RequestParam String provider,
            @RequestHeader("X-Provider-Api-Key") String apiKey
    ) {
        return aiAgentService.listProviderModels(provider, apiKey);
    }
}
