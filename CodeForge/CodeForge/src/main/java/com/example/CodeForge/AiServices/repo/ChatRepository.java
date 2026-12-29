package com.example.CodeForge.AiServices.repo;

import com.example.CodeForge.AiServices.model.Chat;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface ChatRepository extends JpaRepository<Chat, String> {
    Optional<Chat> findBySessionIdAndUserIdAndProjectId(UUID sessionId, String userId, String projectId);
}
