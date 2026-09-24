package com.acrisson.miniglpi.config;

import com.acrisson.miniglpi.websocket.RealtimeWebSocket;
import jakarta.servlet.ServletContext;
import jakarta.servlet.ServletException;
import jakarta.websocket.DeploymentException;
import jakarta.websocket.server.ServerContainer;
import org.springframework.boot.web.servlet.ServletContextInitializer;
import org.springframework.context.annotation.Configuration;

@Configuration
public class WebSocketConfig implements ServletContextInitializer {
    @Override
    public void onStartup(ServletContext servletContext) throws ServletException {
        ServerContainer serverContainer = (ServerContainer) servletContext.getAttribute("jakarta.websocket.server.ServerContainer");

        if (serverContainer != null) {
            try {
                serverContainer.addEndpoint(RealtimeWebSocket.class);
            } catch (DeploymentException e) {
                throw new ServletException("Nao foi possivel iniciar o WebSocket de tempo real", e);
            }
        }
    }
}
