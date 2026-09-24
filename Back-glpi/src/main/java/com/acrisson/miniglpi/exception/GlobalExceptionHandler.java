package com.acrisson.miniglpi.exception;
import jakarta.servlet.http.HttpServletRequest;
import java.util.*;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.bind.MethodArgumentNotValidException;

@RestControllerAdvice
public class GlobalExceptionHandler {
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(GlobalExceptionHandler.class);
    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ApiError> business(BusinessException e,HttpServletRequest r) {return result(e,r,400,"BUSINESS_RULE",e.getMessage(),e.field()==null?Map.of():Map.of(e.field(),e.getMessage()));}
    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
        org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
        org.springframework.web.bind.ServletRequestBindingException.class,IllegalArgumentException.class})
    public ResponseEntity<ApiError> malformed(Exception e,HttpServletRequest r) {return result(e,r,400,null,null,Map.of());}
    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ApiError> validation(MethodArgumentNotValidException e,HttpServletRequest r) {
        Map<String,String> fields=new LinkedHashMap<>();
        e.getBindingResult().getFieldErrors().forEach(f->fields.putIfAbsent(f.getField(),validationMessage(f.getCode())));
        return result(e,r,400,"VALIDATION_ERROR","Confira os campos destacados para continuar.",fields);
    }
    @ExceptionHandler(jakarta.validation.ConstraintViolationException.class)
    public ResponseEntity<ApiError> constraints(jakarta.validation.ConstraintViolationException e,HttpServletRequest r) {
        Map<String,String> fields=new LinkedHashMap<>();
        e.getConstraintViolations().forEach(v->{String path=v.getPropertyPath().toString();fields.putIfAbsent(path.substring(path.lastIndexOf('.')+1),validationMessage(v.getConstraintDescriptor().getAnnotation().annotationType().getSimpleName()));});
        return result(e,r,400,"VALIDATION_ERROR","Confira os campos destacados para continuar.",fields);
    }
    private String validationMessage(String code) {return switch(code==null?"":code) {
        case "Email" -> "Informe um endereço de e-mail válido.";
        case "NotBlank","NotEmpty","NotNull" -> "Preencha este campo.";
        case "Size","Length" -> "Confira o tamanho permitido para este campo.";
        case "Min","Max","Positive","PositiveOrZero","DecimalMin","DecimalMax" -> "Informe um valor dentro do limite permitido.";
        case "Pattern" -> "Confira o formato informado para este campo.";
        default -> "Confira o valor informado para este campo.";
    };}
    @ExceptionHandler(org.springframework.security.core.AuthenticationException.class)
    public ResponseEntity<ApiError> authentication(Exception e,HttpServletRequest r) {
        return result(e,r,401,"INVALID_CREDENTIALS","Não foi possível entrar. Confira o e-mail, a senha e a confirmação do cadastro.",Map.of());
    }
    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    public ResponseEntity<ApiError> denied(Exception e,HttpServletRequest r) {return result(e,r,403,null,null,Map.of());}
    @ExceptionHandler({ResourceNotFoundException.class,org.springframework.web.servlet.resource.NoResourceFoundException.class})
    public ResponseEntity<ApiError> missing(Exception e,HttpServletRequest r) {return result(e,r,404,null,r.getRequestURI().startsWith("/usuarios")?"Não encontramos o usuário informado. Verifique os dados e tente novamente.":null,Map.of());}
    @ExceptionHandler({org.springframework.dao.DataIntegrityViolationException.class,org.springframework.dao.OptimisticLockingFailureException.class})
    public ResponseEntity<ApiError> conflict(Exception e,HttpServletRequest r) {
        String message=e instanceof org.springframework.dao.OptimisticLockingFailureException?"Este registro foi alterado por outra pessoa. Atualize a página antes de tentar novamente.":r.getMethod().equals("DELETE")?"Este registro está vinculado a outros dados e não pode ser excluído. Desative-o para preservar o histórico.":null;
        return result(e,r,409,null,message,Map.of());
    }
    @ExceptionHandler({org.springframework.dao.DataAccessException.class,org.springframework.transaction.CannotCreateTransactionException.class})
    public ResponseEntity<ApiError> database(Exception e,HttpServletRequest r) {return result(e,r,503,"DATABASE_UNAVAILABLE",null,Map.of());}
    @ExceptionHandler(com.acrisson.miniglpi.saas.AccountMailException.class)
    public ResponseEntity<ApiError> email(com.acrisson.miniglpi.saas.AccountMailException e,HttpServletRequest r) {
        return result(e,r,503,e.code(),e.code().equals("ACCOUNT_EMAIL_NOT_CONFIGURED")?"O envio de e-mails ainda não está disponível. Procure o responsável pela plataforma para concluir seu cadastro.":"Não foi possível enviar o e-mail agora. Tente novamente em alguns instantes.",Map.of());
    }
    @ExceptionHandler({org.springframework.web.server.ResponseStatusException.class,
        org.springframework.web.HttpRequestMethodNotSupportedException.class,org.springframework.web.HttpMediaTypeNotSupportedException.class,
        org.springframework.web.HttpMediaTypeNotAcceptableException.class,org.springframework.web.multipart.MaxUploadSizeExceededException.class,
        org.springframework.web.method.annotation.HandlerMethodValidationException.class})
    public ResponseEntity<ApiError> protocol(Exception e,HttpServletRequest r) {
        var problem=(org.springframework.web.ErrorResponse)e;
        var response=result(e,r,problem.getStatusCode().value(),null,null,Map.of());
        return ResponseEntity.status(response.getStatusCode()).headers(problem.getHeaders()).body(response.getBody());
    }
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiError> unexpected(Exception e,HttpServletRequest r) {return result(e,r,500,null,null,Map.of());}
    private ResponseEntity<ApiError> result(Exception e,HttpServletRequest r,int status,String code,String message,Map<String,String> fields) {
        ApiError body=ApiErrors.create(r,status,code==null?ApiErrors.code(status):code,message==null?ApiErrors.message(status):message,fields);
        if(status>=500) log.error("request_failed supportId={} code={} method={}",body.supportId(),body.code(),r.getMethod(),e);
        else log.warn("request_rejected supportId={} code={} method={}",body.supportId(),body.code(),r.getMethod(),e);
        r.setAttribute("errorLogged",true);
        return ResponseEntity.status(status).header("X-Request-Id",body.requestId()).header("X-Support-Id",body.supportId()).body(body);
    }
}
