package com.example.CodeForge.AiServices.repo;

import com.example.CodeForge.AiServices.model.Chat;
import com.example.CodeForge.AiServices.model.Message;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

@SpringBootTest
@Transactional
class AiChatPersistenceTest {
    @Autowired
    private ChatRepository chatRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Test
    void storesChatMessagesAndReturnsAtMostFifteenPerSpeaker() {
        Chat chat = new Chat();
        chat.setUserId(UUID.randomUUID().toString());
        chat.setProjectId(UUID.randomUUID().toString());
        chat.setSessionId(UUID.randomUUID());
        chat = chatRepository.saveAndFlush(chat);
        assertNotNull(chat.getChatId());

        Instant firstMessageTime = Instant.parse("2026-01-01T00:00:00Z");
        List<Message> messages = new ArrayList<>();
        for (int index = 0; index < 20; index++) {
            messages.add(createMessage(
                    chat,
                    chat.getUserId(),
                    Message.USER,
                    "user-" + index,
                    firstMessageTime.plusSeconds(index * 2L)
            ));
            messages.add(createMessage(
                    chat,
                    Message.ASSISTANT,
                    Message.ASSISTANT,
                    "assistant-" + index,
                    firstMessageTime.plusSeconds(index * 2L + 1)
            ));
        }
        messageRepository.saveAllAndFlush(messages);

        List<Message> userHistory = messageRepository
                .findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(chat.getChatId(), Message.USER);
        List<Message> assistantHistory = messageRepository
                .findTop5ByChat_ChatIdAndSenderTypeOrderByCreatedAtDescMessageIdDesc(
                        chat.getChatId(),
                        Message.ASSISTANT
                );

        assertEquals(5, userHistory.size());
        assertEquals("user-19", userHistory.get(0).getContent());
        assertEquals("user-15", userHistory.get(4).getContent());
        assertEquals(15, assistantHistory.size());
        assertEquals("assistant-19", assistantHistory.get(0).getContent());
        assertEquals("assistant-5", assistantHistory.get(14).getContent());
    }

    private Message createMessage(Chat chat, String senderId, String senderType, String content, Instant createdAt) {
        Message message = new Message();
        message.setChat(chat);
        message.setSenderId(senderId);
        message.setSenderType(senderType);
        message.setContent(content);
        message.setCreatedAt(createdAt);
        return message;
    }
}
