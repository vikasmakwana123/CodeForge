package com.example.CodeForge.AiServices.repo;

import com.example.CodeForge.AiServices.model.Message;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface MessageRepository extends JpaRepository<Message, Long> {
    List<Message> findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
            String chatId,
            String senderType
    );
}
