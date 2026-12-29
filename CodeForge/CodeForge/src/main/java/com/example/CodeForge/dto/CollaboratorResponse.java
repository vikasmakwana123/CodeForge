package com.example.CodeForge.dto;

import com.example.CodeForge.models.User;

import java.util.UUID;

public record CollaboratorResponse(UUID id, String email) {
    public static CollaboratorResponse from(User user) {
        return new CollaboratorResponse(user.getId(), user.getEmail());
    }
}
