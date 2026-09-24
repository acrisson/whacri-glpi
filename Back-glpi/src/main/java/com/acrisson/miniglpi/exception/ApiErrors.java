package com.acrisson.miniglpi.exception;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Instant;
import java.util.*;
public final class ApiErrors {
    private ApiErrors() {}
    public static String requestId(HttpServletRequest r) {
        if(r.getAttribute("requestId")!=null) return r.getAttribute("requestId").toString();
        String supplied=r.getHeader("X-Request-Id");
        String id=supplied!=null && supplied.matches("[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}") ? supplied.toLowerCase(Locale.ROOT) : UUID.randomUUID().toString();
        r.setAttribute("requestId",id);return id;
    }
    public static String code(int status) { return switch(status) {
        case 400 -> "VALIDATION_ERROR"; case 401 -> "AUTHENTICATION_REQUIRED"; case 403 -> "ACCESS_DENIED";
        case 404 -> "RESOURCE_NOT_FOUND"; case 405 -> "METHOD_NOT_ALLOWED"; case 406,415 -> "UNSUPPORTED_CONTENT";
        case 409 -> "DATA_CONFLICT"; case 413 -> "PAYLOAD_TOO_LARGE"; case 429 -> "RATE_LIMITED";
        case 502 -> "UPSTREAM_ERROR"; case 503 -> "SERVICE_UNAVAILABLE"; case 504 -> "SERVICE_TIMEOUT";
        default -> "INTERNAL_ERROR";
    }; }
    public static String message(int status) { return switch(status) {
        case 400 -> "Verifique os dados informados e tente novamente.";
        case 401 -> "Sua sessão expirou. Entre novamente para continuar.";
        case 403 -> "Você não tem permissão para esta ação. Procure o administrador da sua empresa.";
        case 404 -> "Não encontramos o registro solicitado. Atualize a página e confira os dados.";
        case 405 -> "Esta ação não está disponível. Atualize a página e tente novamente.";
        case 406,415 -> "O formato enviado não é aceito. Confira o arquivo ou os dados e tente novamente.";
        case 409 -> "Já existe um cadastro utilizando essas informações. Confira os dados antes de tentar novamente.";
        case 413 -> "O conteúdo excede o tamanho permitido. Reduza o arquivo e tente novamente.";
        case 429 -> "Foram feitas muitas tentativas. Aguarde alguns minutos antes de tentar novamente.";
        case 503 -> "O serviço está temporariamente indisponível. Tente novamente em alguns instantes.";
        case 504 -> "A operação demorou mais que o esperado. Confira se ela foi concluída antes de repetir.";
        default -> "Não conseguimos concluir sua solicitação neste momento. Tente novamente em alguns instantes.";
    }; }
    public static ApiError create(HttpServletRequest r,int status,String code,String message,Map<String,String> fields) {
        String id=requestId(r);
        return new ApiError(false,status,code,message,fields.entrySet().stream().map(e->new ApiError.Detail(e.getKey(),e.getValue())).toList(),Instant.now(),"ERRO-"+id,id,message,fields);
    }
}
