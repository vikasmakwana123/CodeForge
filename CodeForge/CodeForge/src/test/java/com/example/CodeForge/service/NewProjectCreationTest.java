package com.example.CodeForge.service;

import com.example.CodeForge.models.Project;
import com.example.CodeForge.models.ProjectStatus;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class NewProjectCreationTest {
    @Mock
    private ProjectService projectService;

    @TempDir
    private Path tempDirectory;

    @Test
    void includesBuildOutputInProjectTree() throws IOException {
        UUID projectId = UUID.randomUUID();
        UUID userId = UUID.randomUUID();
        Path appRoot = tempDirectory.resolve(projectId.toString()).resolve("my-project");
        Path buildFile = appRoot.resolve("dist/assets/index.html");
        Files.createDirectories(buildFile.getParent());
        Files.writeString(buildFile, "<html></html>");
        Files.createDirectories(appRoot.resolve("node_modules/dependency"));

        Project project = new Project();
        project.setId(projectId);
        project.setStatus(ProjectStatus.READY);
        project.setRootPath(appRoot.toString());
        when(projectService.getOwned(projectId, userId)).thenReturn(project);

        NewProjectCreation creator = new NewProjectCreation(projectService);
        ReflectionTestUtils.setField(creator, "baseFolder", tempDirectory.toString());

        NewProjectCreation.FileNode tree = creator.directoryTree(projectId, userId);

        NewProjectCreation.FileNode dist = tree.children.stream()
                .filter(child -> child.name.equals("dist"))
                .findFirst()
                .orElse(null);
        assertNotNull(dist);
        assertTrue(dist.children.get(0).children.stream()
                .anyMatch(child -> child.name.equals("index.html")));
        assertTrue(tree.children.stream().noneMatch(child -> child.name.equals("node_modules")));
    }
}
