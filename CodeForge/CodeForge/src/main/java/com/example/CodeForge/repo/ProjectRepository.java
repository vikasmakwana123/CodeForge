package com.example.CodeForge.repo;

import com.example.CodeForge.models.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {
    @EntityGraph(attributePaths = "owner")
    Optional<Project> findByIdAndOwnerId(UUID id, UUID ownerId);
    @EntityGraph(attributePaths = "owner")
    List<Project> findAllByOwnerIdOrderByCreatedAtDesc(UUID ownerId);

    @EntityGraph(attributePaths = "owner")
    @Query("select p from Project p left join p.collaborators c where p.id = :projectId and (p.owner.id = :userId or c.id = :userId)")
    Optional<Project> findAccessibleById(@Param("projectId") UUID projectId, @Param("userId") UUID userId);

    @EntityGraph(attributePaths = "owner")
    @Query("select distinct p from Project p join p.collaborators c where c.id = :userId order by p.createdAt desc")
    List<Project> findAllSharedWithUser(@Param("userId") UUID userId);

    @Query("select c.id from Project p join p.collaborators c where p.id = :projectId")
    List<UUID> findCollaboratorIds(@Param("projectId") UUID projectId);
}
