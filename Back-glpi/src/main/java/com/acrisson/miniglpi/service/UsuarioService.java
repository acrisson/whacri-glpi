package com.acrisson.miniglpi.service;

import com.acrisson.miniglpi.exception.ResourceNotFoundException;
import com.acrisson.miniglpi.model.Role;
import com.acrisson.miniglpi.model.Usuario;
import com.acrisson.miniglpi.repository.UsuarioRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.util.List;
import com.acrisson.miniglpi.tenant.TenantContext;

@Service
@RequiredArgsConstructor
public class UsuarioService {
    private final UsuarioRepository usuarioRepository;
    private final PasswordEncoder passwordEncoder;

    public Usuario criar(Usuario usuario) {
        com.acrisson.miniglpi.security.TenantRelations.rejectSuppliedId(usuario);
        normalizarIdentificacao(usuario);
        var empresa = TenantContext.require();
        usuario.setEmpresa(empresa);
        if (usuario.getEmail() == null || usuario.getEmail().isBlank()) throw new com.acrisson.miniglpi.exception.BusinessException("email", "E-mail é obrigatório");
        usuarioRepository.findByEmpresaIdAndEmail(empresa.getId(), usuario.getEmail()).ifPresent(existing -> {
            throw new com.acrisson.miniglpi.exception.BusinessException("email", "Já existe um usuário com este e-mail");
        });
        validarSenha(usuario.getSenha());
        usuario.setSenha(passwordEncoder.encode(usuario.getSenha()));
        if (usuario.getRole() == null) usuario.setRole(Role.USUARIO);
        usuario.setCargo(normalizarCargo(usuario.getCargo()));
        if (usuario.getAtivo() == null) usuario.setAtivo(true);
        return usuarioRepository.save(usuario);
    }

    public Usuario buscar(Long id) {
        Usuario usuario = usuarioRepository.findById(id).orElseThrow(() -> new ResourceNotFoundException("Usuário não encontrado"));
        if (usuario.getEmpresa() == null || !TenantContext.requireId().equals(usuario.getEmpresa().getId())) {
            throw new ResourceNotFoundException("Usuário não encontrado");
        }
        return usuario;
    }

    public List<Usuario> listar() {
        return usuarioRepository.findAllByEmpresaIdOrderByNomeAsc(TenantContext.requireId());
    }

    public Usuario atualizar(Long id, Usuario usuario) {
        Usuario existente = buscar(id);
        if (usuario.getNome() != null) existente.setNome(usuario.getNome().trim());
        if (usuario.getEmail() != null) {
            String email = usuario.getEmail().trim().toLowerCase();
            usuarioRepository.findByEmpresaIdAndEmail(TenantContext.requireId(), email)
                    .filter(found -> !found.getId().equals(id))
                    .ifPresent(found -> { throw new com.acrisson.miniglpi.exception.BusinessException("email", "Já existe um usuário com este e-mail"); });
            existente.setEmail(email);
        }
        if (usuario.getRole() != null) existente.setRole(usuario.getRole());
        if (usuario.getCargo() != null) existente.setCargo(normalizarCargo(usuario.getCargo()));
        if (usuario.getAtivo() != null) existente.setAtivo(usuario.getAtivo());
        if (usuario.getSenha() != null && !usuario.getSenha().isBlank()) { validarSenha(usuario.getSenha()); existente.setSenha(passwordEncoder.encode(usuario.getSenha())); }
        return usuarioRepository.save(existente);
    }

    public Usuario atualizarSenha(Long id, String senha) {
        if (senha == null || senha.isBlank()) throw new com.acrisson.miniglpi.exception.BusinessException("senha", "Senha é obrigatória");
        validarSenha(senha);
        Usuario usuario = buscar(id);
        usuario.setSenha(passwordEncoder.encode(senha));
        return usuarioRepository.save(usuario);
    }

    public void deletar(Long id) {
        buscar(id);
        usuarioRepository.deleteById(id);
    }

    private void normalizarIdentificacao(Usuario usuario) {
        if (usuario.getNome() != null) usuario.setNome(usuario.getNome().trim());
        if (usuario.getEmail() != null) usuario.setEmail(usuario.getEmail().trim().toLowerCase());
    }

    public static void validarSenha(String senha) {
        if (senha == null || senha.length() < 8 || senha.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new com.acrisson.miniglpi.exception.BusinessException("senha", "A senha deve ter pelo menos 8 caracteres e no máximo 72 bytes");
        }
    }

    private String normalizarCargo(String cargo) {
        return cargo == null || cargo.trim().isBlank() ? null : cargo.trim();
    }
}
