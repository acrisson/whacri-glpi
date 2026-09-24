package com.acrisson.miniglpi.config;

import jakarta.persistence.EntityManagerFactory;
import org.springframework.context.annotation.Configuration;
import org.springframework.orm.jpa.support.OpenEntityManagerInViewInterceptor;
import org.springframework.web.servlet.config.annotation.*;

/** Entity responses keep their existing lazy-loading contract, but cross-database administrative
 * operations must create an independent persistence context for each transaction. */
@Configuration
public class TenantPersistenceViewConfig implements WebMvcConfigurer {
  private final EntityManagerFactory emf;
  public TenantPersistenceViewConfig(EntityManagerFactory emf) { this.emf = emf; }
  @Override public void addInterceptors(InterceptorRegistry registry) {
    var view = new OpenEntityManagerInViewInterceptor(); view.setEntityManagerFactory(emf);
    registry.addWebRequestInterceptor(view).addPathPatterns("/**")
        .excludePathPatterns("/platform/**", "/public/saas/accounts/signup",
            "/public/saas/accounts/forgot", "/public/saas/accounts/resend", "/public/saas/empresas");
  }
}
