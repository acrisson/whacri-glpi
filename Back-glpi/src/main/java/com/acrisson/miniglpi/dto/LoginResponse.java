package com.acrisson.miniglpi.dto;

import com.acrisson.miniglpi.model.Usuario;

public record LoginResponse(String mensagem, String email, Usuario usuario) {}
