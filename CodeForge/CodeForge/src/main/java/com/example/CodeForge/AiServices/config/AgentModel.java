package com.example.CodeForge.AiServices.config;

public enum AgentModel {

    GROQ("openai/gpt-oss-120b"),

    GROQ_LLAMA_3_3_70B("llama-3.3-70b-versatile"),

    GROQ_QWEN_3_8_27B("qwen/qwen3.8-27b"),

    OPENAI_FAST("gpt-6-luna"),

    OPENAI_STANDARD("gpt-6.2-sol"),

    OPENAI_ADVANCED("gpt-6.3-astra");

    private final String modelId;

    AgentModel(String modelId) {
        this.modelId = modelId;
    }

    public String getModelId() {
        return modelId;
    }
}
