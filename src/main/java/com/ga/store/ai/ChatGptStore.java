package com.ga.store.ai;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

import java.io.IOException;
import java.nio.file.*;
import java.nio.file.attribute.*;
import java.time.Instant;
import java.util.*;

/** Owner-only, local runtime storage. Credentials are never exposed to the browser or database. */
@Component
@Profile("dev")
@ConditionalOnProperty(name="app.ai.enabled",havingValue="true")
public class ChatGptStore {
    public record Profile(String clientId,String subject,String email,String accessToken,String refreshToken,
                          String idToken,String scope,long expiresAt,long earliestRefreshAt,String model) {
        public boolean granted() { return scope != null && Arrays.asList(scope.split("\\s+")).contains("chatgpt.tokens.use.direct"); }
        public Profile withoutTokens() { return new Profile(clientId,subject,email,null,null,null,"",0,0,model); }
        public Profile withModel(String value) { return new Profile(clientId,subject,email,accessToken,refreshToken,idToken,scope,expiresAt,earliestRefreshAt,value); }
        @Override public String toString() { return "ChatGPT profile [credentials redacted]"; }
    }
    public record State(String hostId,String selectedClientId,Map<String,Profile> profiles) {}
    private final Path directory;
    private final JsonMapper json = JsonMapper.builder().build();
    private State state;

    public ChatGptStore() { this(Path.of(".local","ai")); }
    ChatGptStore(Path directory) { this.directory = directory.toAbsolutePath().normalize(); }

    public synchronized State read() {
        if (state != null) return state;
        Path file = directory.resolve("chatgpt.json");
        try {
            if (Files.exists(file)) state = json.readValue(Files.readString(file),State.class);
            else { state = new State("urn:uuid:" + UUID.randomUUID(),null,new LinkedHashMap<>()); save(state); }
            return state;
        } catch (IOException | RuntimeException exception) {
            throw new AiException(503,"credential_storage","Could not open protected local ChatGPT storage.");
        }
    }

    public synchronized void save(State next) {
        try {
            Files.createDirectories(directory);
            restrict(directory);
            Path temporary = Files.createTempFile(directory,"chatgpt-",".tmp");
            try {
                restrict(temporary);
                Files.writeString(temporary,json.writeValueAsString(next));
                try { Files.move(temporary,directory.resolve("chatgpt.json"),StandardCopyOption.REPLACE_EXISTING,StandardCopyOption.ATOMIC_MOVE); }
                catch (AtomicMoveNotSupportedException exception) { Files.move(temporary,directory.resolve("chatgpt.json"),StandardCopyOption.REPLACE_EXISTING); }
                state = next;
            } finally { Files.deleteIfExists(temporary); }
        } catch (IOException exception) { throw new AiException(503,"credential_storage","Could not save protected local ChatGPT credentials."); }
    }

    public synchronized Profile selected() {
        State current = read(); return current.selectedClientId()==null ? null : current.profiles().get(current.selectedClientId());
    }
    public synchronized void put(Profile profile,boolean select) {
        State current = read(); Map<String,Profile> profiles = new LinkedHashMap<>(current.profiles());
        profiles.put(profile.clientId(),profile);
        save(new State(current.hostId(),select ? profile.clientId() : current.selectedClientId(),profiles));
    }

    private void restrict(Path path) throws IOException {
        PosixFileAttributeView posix = Files.getFileAttributeView(path,PosixFileAttributeView.class);
        if (posix != null) { posix.setPermissions(PosixFilePermissions.fromString(Files.isDirectory(path) ? "rwx------" : "rw-------")); return; }
        AclFileAttributeView acl = Files.getFileAttributeView(path,AclFileAttributeView.class);
        if (acl == null) throw new IOException("Owner-only file permissions are unavailable");
        AclEntry.Builder rule = AclEntry.newBuilder().setType(AclEntryType.ALLOW)
                .setPrincipal(Files.getOwner(path)).setPermissions(EnumSet.allOf(AclEntryPermission.class));
        if (Files.isDirectory(path)) rule.setFlags(AclEntryFlag.DIRECTORY_INHERIT,AclEntryFlag.FILE_INHERIT);
        acl.setAcl(List.of(rule.build()));
    }
}
