package com.acrisson.miniglpi.tenant;

import com.acrisson.miniglpi.model.EmpresaOmnichannel;

public final class TenantContext {
    private static final ThreadLocal<EmpresaOmnichannel> CURRENT = new ThreadLocal<>();

    private TenantContext() {}

    public static void set(EmpresaOmnichannel empresa) { CURRENT.set(empresa); }
    public static EmpresaOmnichannel get() { return CURRENT.get(); }
    public static EmpresaOmnichannel require() {
        EmpresaOmnichannel empresa = CURRENT.get();
        if (empresa == null) throw new IllegalStateException("Empresa não identificada. Acesse pelo endereço whacri.com/nome-da-empresa");
        return empresa;
    }
    public static Long requireId() { return require().getId(); }
    public static void clear() { CURRENT.remove(); }
}
