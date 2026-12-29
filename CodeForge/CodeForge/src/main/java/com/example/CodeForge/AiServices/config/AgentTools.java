
package com.example.CodeForge.AiServices.config;

import com.example.CodeForge.service.FileService;
import dev.langchain4j.agent.tool.Tool;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

public class AgentTools {

    private final FileService fileService;

    // Context belonging to the current agent session
    private final UUID projectId;
    private final UUID userId;

    public AgentTools(
            FileService fileService,
            UUID projectId,
            UUID userId
    ) {
        this.fileService = fileService;
        this.projectId = projectId;
        this.userId = userId;
    }

    // CREATE FILE
    @Tool("Create a new file at the specified relative path inside the current project.")
    public String createFile(String filePath) throws IOException {

        fileService.createFile(projectId, userId, filePath);

        return "File created successfully: " + filePath;
    }

    // CREATE FOLDER
    @Tool("Create a new folder inside the current project.")
    public String createFolder(String folderPath) throws IOException {

        fileService.createFolder(projectId, userId, folderPath);

        return "Folder created successfully: " + folderPath;
    }

    // READ FILE
    @Tool("Read and return the complete text content of a file.")
    public String readFile(String filePath) throws IOException {

        return fileService.readFile(projectId, userId, filePath);
    }

    // UPDATE / WRITE FILE
    @Tool("Write new content to a file. Creates the file if it does not exist, otherwise replaces its entire content.")
    public String updateFile(
            String filePath,
            String newContent
    ) throws IOException {

        fileService.writeFile(
                projectId,
                userId,
                filePath,
                newContent
        );

        return "File updated successfully: " + filePath;
    }

    // DELETE FILE OR FOLDER
    @Tool("Delete a file or folder and its contents from the current project.")
    public String deleteFile(String filePath) throws IOException {

        fileService.delete(projectId, userId, filePath);

        return "Deleted successfully: " + filePath;
    }

    // LIST DIRECTORY
    @Tool("List all files and folders inside a directory in the current project. Use an empty directoryPath or '.' to list the project root.")
    public List<String> listDirectory(String directoryPath) throws IOException {
        String safeDirectoryPath = directoryPath == null || directoryPath.isBlank() ? "." : directoryPath;
        return fileService.listDirectory(
                projectId,
                userId,
                safeDirectoryPath
        );
    }

    // CHECK IF FILE EXISTS
    @Tool("Check whether a file or folder exists at the specified path.")
    public boolean checkFileExists(String filePath) {

        return fileService.exists(
                projectId,
                userId,
                filePath
        );
    }
}
