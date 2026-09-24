package com.acrisson.miniglpi.security;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.data.domain.*;
import com.acrisson.miniglpi.tenant.TenantContext;
@RestController @RequestMapping("/audit") @RequiredArgsConstructor
public class AuditController {
    private final AuditRepository repository;
    @GetMapping public Page<AuditEvent> list(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="25") int size) {
        return repository.findByEmpresaIdOrderByOccurredAtDesc(TenantContext.requireId(),PageRequest.of(Math.max(0,page),Math.max(1,Math.min(100,size))));
    }
}
