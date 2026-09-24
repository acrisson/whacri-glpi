package com.acrisson.miniglpi.config;

import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import javax.sql.DataSource;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.CommandLineRunner;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.annotation.Value;

@Component
@RequiredArgsConstructor
public class DataInitializer implements CommandLineRunner {
    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;
    @Qualifier("dataSource")
    private final DataSource dataSource;
    @Value("${app.bootstrap-admin.enabled:false}")
    private boolean bootstrapAdminEnabled;
    @Value("${app.bootstrap-admin.email:}")
    private String bootstrapAdminEmail;
    @Value("${app.bootstrap-admin.password:}")
    private String bootstrapAdminPassword;

    @Override
    public void run(String... args) {
        backfillUsuarioAtivo();
        backfillUsuarioCargo();
        backfillChamadoSetorSolicitante();
        backfillAuditTimestamps();

        if (!bootstrapAdminEnabled) {
            return;
        }
        if (bootstrapAdminEmail.isBlank() || bootstrapAdminPassword.length() < 6) {
            throw new IllegalStateException("BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_PASSWORD (mínimo 6 caracteres) são obrigatórios quando o bootstrap está habilitado");
        }
        usuarioRepository.findByEmail(bootstrapAdminEmail.trim().toLowerCase()).orElseGet(() ->
                usuarioRepository.save(Usuario.builder()
                        .nome("Administrador")
                        .email(bootstrapAdminEmail.trim().toLowerCase())
                        .senha(passwordEncoder.encode(bootstrapAdminPassword))
                        .ativo(true)
                        .cargo("Administrador")
                        .role(Role.ADMIN)
                        .build())
        );
    }

    private void backfillUsuarioAtivo() {
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        try {
            jdbcTemplate.execute("ALTER TABLE usuario ADD COLUMN IF NOT EXISTS ativo BOOLEAN DEFAULT TRUE");
            jdbcTemplate.update("UPDATE usuario SET ativo = TRUE WHERE ativo IS NULL");
            jdbcTemplate.execute("ALTER TABLE usuario ALTER COLUMN ativo SET DEFAULT TRUE");
            jdbcTemplate.execute("ALTER TABLE usuario ALTER COLUMN ativo SET NOT NULL");
        } catch (DataAccessException ignored) {
            // A coluna pode ja existir ou o banco pode nao aceitar algum detalhe do ALTER.
        }
    }

    private void backfillUsuarioCargo() {
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        try {
            jdbcTemplate.execute("ALTER TABLE usuario ADD COLUMN IF NOT EXISTS cargo VARCHAR(120)");
        } catch (DataAccessException ignored) {
            // A coluna pode ja existir ou o banco pode nao aceitar algum detalhe do ALTER.
        }
    }

    private void backfillChamadoSetorSolicitante() {
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        try {
            jdbcTemplate.execute("ALTER TABLE chamado ADD COLUMN IF NOT EXISTS setor_solicitante VARCHAR(120)");
            jdbcTemplate.update("""
                    UPDATE chamado
                    SET setor_solicitante = NULL
                    WHERE UPPER(TRIM(setor_solicitante)) IN (
                        'USUARIO',
                        'USUÃRIO',
                        'ADMIN',
                        'ADMINISTRADOR',
                        'TECNICO',
                        'TÃ‰CNICO',
                        'FINANCEIRO',
                        'NAO INFORMADO',
                        'NÃƒO INFORMADO'
                    )
                    """);
            jdbcTemplate.update("""
                    UPDATE chamado c
                    SET setor_solicitante = u.cargo
                    FROM usuario u
                    WHERE c.usuario_solicitante_id = u.id
                      AND u.cargo IS NOT NULL
                      AND TRIM(u.cargo) <> ''
                      AND UPPER(TRIM(u.cargo)) NOT IN (
                          'USUARIO',
                          'USUÃRIO',
                          'ADMIN',
                          'ADMINISTRADOR',
                          'TECNICO',
                          'TÃ‰CNICO',
                          'FINANCEIRO',
                          'NAO INFORMADO',
                          'NÃƒO INFORMADO'
                      )
                      AND (c.setor_solicitante IS NULL OR TRIM(c.setor_solicitante) = '')
                    """);
        } catch (DataAccessException ignored) {
            // A coluna ou o relacionamento podem variar em bancos ja existentes.
        }
    }

    private void backfillAuditTimestamps() {
        JdbcTemplate jdbcTemplate = new JdbcTemplate(dataSource);
        String[] tables = {
                "equipamento",
                "nota_fiscal",
                "chamado",
                "chamado_anexo",
                "chamado_comentario",
                "usuario",
                "centro_custo"
        };

        for (String table : tables) {
            try {
                jdbcTemplate.update("""
                        UPDATE %s
                        SET created_at = COALESCE(created_at, CURRENT_TIMESTAMP),
                            updated_at = COALESCE(updated_at, created_at, CURRENT_TIMESTAMP)
                        WHERE created_at IS NULL
                           OR updated_at IS NULL
                        """.formatted(table));
            } catch (DataAccessException ignored) {
                // A tabela pode nao existir em ambientes novos ou de teste.
            }
        }
    }
}
