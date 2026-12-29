package com.example.CodeForge.AiServices.dto;

import com.example.CodeForge.AiServices.config.AgentModel;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public class UserAiChat {
    @NotBlank
    private String userMessage;

    @NotNull
    private UUID sessionId;

    @NotNull
    private UUID projectId;

    @NotBlank
    private String agentName;

    private String modelId;

    private String userApiKey;

    private String modelName;

    public UserAiChat() {
    }

    public UserAiChat(String agentName, String modelId, UUID projectId, UUID sessionId, String userApiKey, String userMessage) {
        this.agentName = agentName;
        this.modelId = modelId;
        this.projectId = projectId;
        this.sessionId = sessionId;
        this.userApiKey = userApiKey;
        this.userMessage = userMessage;
    }

    public UserAiChat(String agentName, AgentModel modelId, UUID projectId, UUID sessionId, String userApiKey, String userMessage) {
        this(agentName, modelId == null ? null : modelId.getModelId(), projectId, sessionId, userApiKey, userMessage);
    }


    public String getUserMessage() {
        return userMessage;
    }

    public void setUserMessage(String userMessage) {
        this.userMessage = userMessage;
    }

    public UUID getSessionId() {
        return sessionId;
    }

    public void setSessionId(UUID sessionId) {
        this.sessionId = sessionId;
    }

    public UUID getProjectId() {
        return projectId;
    }

    public void setProjectId(UUID projectId) {
        this.projectId = projectId;
    }

    public String getAgentName() {
        return agentName;
    }

    public void setAgentName(String agentName) {
        this.agentName = agentName;
    }

    public String getModelId() {
        return modelId;
    }

    public void setModelId(String modelId) {
        this.modelId = modelId;
    }

    public String getModelName() {
        return modelName;
    }

    public void setModelName(String modelName) {
        this.modelName = modelName;
    }

    public String getUserApiKey() {
        return userApiKey;
    }

    public void setUserApiKey(String userApiKey) {
        this.userApiKey = userApiKey;
    }
}
