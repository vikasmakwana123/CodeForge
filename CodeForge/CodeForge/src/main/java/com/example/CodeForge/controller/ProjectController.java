package com.example.CodeForge.controller;

import com.example.CodeForge.dto.ProjectRequest;
import com.example.CodeForge.dto.ProjectResponse;
import com.example.CodeForge.dto.CollaboratorRequest;
import com.example.CodeForge.dto.CollaboratorResponse;
import com.example.CodeForge.models.Project;
import com.example.CodeForge.config.PrincipalUserId;
import com.example.CodeForge.service.NewProjectCreation;
import com.example.CodeForge.service.ProjectDeletionService;
import com.example.CodeForge.service.ProjectProvisioner;
import com.example.CodeForge.service.ProjectService;
import com.example.CodeForge.service.ProjectTerminalService;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/projects")
public class ProjectController {
    private final ProjectService projectService;
    private final ProjectDeletionService deletionService;
    private final ProjectProvisioner provisioner;
    private final NewProjectCreation newProjectCreation;
    private final ProjectTerminalService terminalService;

    public ProjectController(
            ProjectService projectService,
            ProjectDeletionService deletionService,
            ProjectProvisioner provisioner,
            NewProjectCreation newProjectCreation,
            ProjectTerminalService terminalService
    ) {
        this.projectService = projectService;
        this.deletionService = deletionService;
        this.provisioner = provisioner;
        this.newProjectCreation = newProjectCreation;
        this.terminalService = terminalService;
    }

    @PostMapping({"", "/create"})
    public ResponseEntity<ProjectResponse> createProject(
            @RequestBody ProjectRequest request,
            Principal principal
    ) {
        UUID ownerId = PrincipalUserId.resolve(principal);
        Project project = projectService.createPending(
                ownerId,
                request.getName(),
                request.getType()
        );
        provisioner.provision(project.getId());
        return ResponseEntity.accepted().body(ProjectResponse.from(projectService.getOwned(project.getId(), ownerId)));
    }

    @GetMapping
    public List<ProjectResponse> listProjects(Principal principal) {
        return projectService.listOwned(PrincipalUserId.resolve(principal)).stream()
                .map(ProjectResponse::from)
                .toList();
    }

    @GetMapping("/shared")
    public List<ProjectResponse> listSharedProjects(Principal principal) {
        return projectService.listShared(PrincipalUserId.resolve(principal)).stream()
                .map(ProjectResponse::from)
                .toList();
    }

    @GetMapping("/{projectId}")
    public ProjectResponse getProject(
            @PathVariable UUID projectId,
            Principal principal
    ) {
        return ProjectResponse.from(projectService.getAccessible(projectId, PrincipalUserId.resolve(principal)));
    }

    @GetMapping("/{projectId}/tree")
    public NewProjectCreation.FileNode getProjectTree(
            @PathVariable UUID projectId,
            Principal principal
    ) {
        return newProjectCreation.directoryTree(projectId, PrincipalUserId.resolve(principal));
    }

    @GetMapping("/{projectId}/download")
    public ResponseEntity<byte[]> downloadProject(@PathVariable UUID projectId, Principal principal) throws IOException {
        Project project = projectService.getAccessible(projectId, PrincipalUserId.resolve(principal));
        if (project.getStatus() != com.example.CodeForge.models.ProjectStatus.READY || project.getRootPath() == null) {
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.CONFLICT, "Project is not ready");
        }

        Path root = Path.of(project.getRootPath()).toAbsolutePath().normalize();
        if (!Files.isDirectory(root, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(root)) {
            throw new org.springframework.web.server.ResponseStatusException(HttpStatus.NOT_FOUND, "Project files are unavailable");
        }

        ByteArrayOutputStream archive = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(archive)) {
            try (var paths = Files.walk(root)) {
                for (Path path : paths.filter(candidate -> !candidate.equals(root)).toList()) {
                    if (Files.isSymbolicLink(path)) continue;
                    String entryName = root.relativize(path).toString().replace("\\", "/");
                    if (Files.isDirectory(path, LinkOption.NOFOLLOW_LINKS)) entryName += "/";
                    zip.putNextEntry(new ZipEntry(entryName));
                    if (Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS)) Files.copy(path, zip);
                    zip.closeEntry();
                }
            }
        }

        String filename = project.getName().replaceAll("[^A-Za-z0-9._-]", "_") + ".zip";
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("application/zip"))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(archive.toByteArray());
    }

    @GetMapping("/{projectId}/collaborators")
    public List<CollaboratorResponse> listCollaborators(@PathVariable UUID projectId, Principal principal) {
        return projectService.listCollaborators(projectId, PrincipalUserId.resolve(principal));
    }

    @PostMapping("/{projectId}/collaborators")
    @ResponseStatus(HttpStatus.CREATED)
    public void addCollaborator(
            @PathVariable UUID projectId,
            @RequestBody CollaboratorRequest request,
            Principal principal
    ) {
        projectService.addCollaborator(projectId, PrincipalUserId.resolve(principal), request.email());
    }

    @DeleteMapping("/{projectId}/collaborators/{collaboratorId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeCollaborator(
            @PathVariable UUID projectId,
            @PathVariable UUID collaboratorId,
            Principal principal
    ) {
        projectService.removeCollaborator(projectId, PrincipalUserId.resolve(principal), collaboratorId);
    }

    @PostMapping("/{projectId}/preview")
    public ProjectResponse startPreview(@PathVariable UUID projectId, Principal principal) {
        return ProjectResponse.from(terminalService.startPreview(projectId, PrincipalUserId.resolve(principal)));
    }

    @DeleteMapping("/{projectId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteProject(@PathVariable UUID projectId, Principal principal) {
        deletionService.deleteOwned(projectId, PrincipalUserId.resolve(principal));
    }
}
