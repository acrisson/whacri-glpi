package com.acrisson.miniglpi.security;

import com.acrisson.miniglpi.repository.UsuarioRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
@RequiredArgsConstructor
public class UsuarioDetailsService implements UserDetailsService {
    private final UsuarioRepository usuarioRepository;

    @Override
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        String[] parts = username.split("\\|", 2);
        if (parts.length != 2) throw new UsernameNotFoundException("Empresa não identificada");
        String slug = parts[0].trim().toLowerCase();
        String email = parts[1].trim().toLowerCase();
        var usuario = usuarioRepository.findByEmpresaSlugIgnoreCaseAndEmail(slug, email)
                .orElseThrow(() -> new UsernameNotFoundException("Usuário não encontrado"));
        if (usuario.getEmpresa() == null || !usuario.getEmpresa().isAtiva()) throw new UsernameNotFoundException("Usuário não encontrado");

        return new TenantUser(usuario);
    }
}
