package com.example.CodeForge.service;

import com.example.CodeForge.models.Project;
import com.example.CodeForge.models.ProjectStatus;
import com.example.CodeForge.dto.CollaboratorResponse;
import com.example.CodeForge.repo.ProjectRepository;
import com.example.CodeForge.repo.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ProjectService {
    private static final Set<String> SUPPORTED_TYPES = Set.of(
            "react", "vue", "angular", "next", "nextjs", "next.js", "node", "nodejs",
            "spring", "springboot", "spring-boot", "vite"
    );

    private final ProjectRepository projects;
    private final UserRepository users;

    @Transactional
    public Project createPending(UUID userId, String name, String type) {
        if (name == null || !name.matches("^[a-zA-Z][a-zA-Z0-9-]{0,39}$")) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Name must be letters, digits, '-' (max 40)"
            );
        }
        if (type == null || !SUPPORTED_TYPES.contains(type.trim().toLowerCase(Locale.ROOT))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unsupported project type: " + type);
        }

        Project project = new Project();
        project.setOwner(users.getReferenceById(userId));
        project.setName(name);
        project.setAppType(type.trim().toLowerCase(Locale.ROOT));
        project.setStatus(ProjectStatus.CREATING);
        return projects.save(project);
    }

    @Transactional(readOnly = true)
    public Project getOwned(UUID projectId, UUID userId) {
        return projects.findByIdAndOwnerId(projectId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @Transactional(readOnly = true)
    public Project getAccessible(UUID projectId, UUID userId) {
        return projects.findAccessibleById(projectId, userId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @Transactional(readOnly = true)
    public List<Project> listOwned(UUID userId) {
        return projects.findAllByOwnerIdOrderByCreatedAtDesc(userId);
    }

    @Transactional(readOnly = true)
    public List<Project> listShared(UUID userId) {
        return projects.findAllSharedWithUser(userId);
    }

    @Transactional
    public List<CollaboratorResponse> listCollaborators(UUID projectId, UUID ownerId) {
        Project project = getOwned(projectId, ownerId);
        return project.getCollaborators().stream().map(CollaboratorResponse::from)
                .sorted(java.util.Comparator.comparing(CollaboratorResponse::email)).toList();
    }

    @Transactional
    public void addCollaborator(UUID projectId, UUID ownerId, String email) {
        Project project = getOwned(projectId, ownerId);
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Collaborator email is required");
        }
        var collaborator = users.findByEmailIgnoreCase(email.trim())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No CodeForge account was found for that email"));
        if (collaborator.getId().equals(ownerId)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The project owner is already a member");
        }
        if (!project.getCollaborators().add(collaborator)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That user is already a collaborator");
        }
        projects.save(project);
    }

    @Transactional
    public void removeCollaborator(UUID projectId, UUID ownerId, UUID collaboratorId) {
        Project project = getOwned(projectId, ownerId);
        boolean removed = project.getCollaborators().removeIf(user -> user.getId().equals(collaboratorId));
        if (!removed) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Collaborator was not found");
        projects.save(project);
    }
}
