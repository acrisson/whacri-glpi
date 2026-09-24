package com.acrisson.miniglpi.controller;

import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupCompleteRequest;
import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupConfigResponse;
import com.acrisson.miniglpi.dto.OmnichannelDtos.MetaEmbeddedSignupResult;
import com.acrisson.miniglpi.service.MetaEmbeddedSignupService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/omnichannel/meta/embedded-signup")
@RequiredArgsConstructor
public class MetaEmbeddedSignupController {
    private final MetaEmbeddedSignupService signupService;

    @GetMapping("/config")
    public MetaEmbeddedSignupConfigResponse config() {
        return signupService.config();
    }

    @PostMapping("/complete")
    public MetaEmbeddedSignupResult complete(@Valid @RequestBody MetaEmbeddedSignupCompleteRequest request) {
        return signupService.complete(request);
    }
}
