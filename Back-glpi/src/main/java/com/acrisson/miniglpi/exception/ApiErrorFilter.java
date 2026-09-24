package com.acrisson.miniglpi.exception;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Normalizes errors emitted outside MVC, including authentication and tenant filters. */
@Component @Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class ApiErrorFilter extends OncePerRequestFilter {
    private final ObjectMapper mapper;
    private static final org.slf4j.Logger log=org.slf4j.LoggerFactory.getLogger(ApiErrorFilter.class);
    public ApiErrorFilter(ObjectMapper mapper){this.mapper=mapper;}
    @Override protected boolean shouldNotFilter(HttpServletRequest r){return r.getRequestURI().startsWith("/ws/");}
    @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain) throws ServletException,IOException {
        String id=ApiErrors.requestId(request),support="ERRO-"+id;
        response.setHeader("X-Request-Id",id);response.setHeader("X-Support-Id",support);
        org.slf4j.MDC.put("requestId",id);
        var wrapped=new ErrorResponseWrapper(response);
        try {
            try {chain.doFilter(request,wrapped);wrapped.finishWriter();}
            catch(Exception e){
                if(response.isCommitted()) {log.error("response_interrupted supportId={}",support,e);throw new ServletException(e);}
                log.error("request_failed supportId={} code=INTERNAL_ERROR",support,e);
                wrapped.resetBuffer();wrapped.setStatus(500);
            }
            if(wrapped.getStatus()>=400 && !response.isCommitted()) {
                byte[] body=wrapped.errors.toByteArray();
                if(!Boolean.TRUE.equals(request.getAttribute("errorLogged")) || body.length==0) {
                    int status=wrapped.getStatus();
                    body=mapper.writeValueAsBytes(ApiErrors.create(request,status,ApiErrors.code(status),ApiErrors.message(status),Map.of()));
                    log.warn("request_rejected supportId={} code={} status={}",support,ApiErrors.code(status),status);
                }
                response.setCharacterEncoding("UTF-8");response.setContentType("application/json");
                response.setContentLength(body.length);response.getOutputStream().write(body);
            }
        } finally {org.slf4j.MDC.remove("requestId");}
    }
    /** Success responses stream normally, including downloads; only error bodies are buffered. */
    private static class ErrorResponseWrapper extends HttpServletResponseWrapper {
        final ByteArrayOutputStream errors=new ByteArrayOutputStream();
        private PrintWriter writer;
        ErrorResponseWrapper(HttpServletResponse r){super(r);}
        @Override public void sendError(int status,String message){setStatus(status);}
        @Override public void sendError(int status){setStatus(status);}
        @Override public void setContentLength(int size){if(getStatus()<400)super.setContentLength(size);}
        @Override public void setContentLengthLong(long size){if(getStatus()<400)super.setContentLengthLong(size);}
        @Override public ServletOutputStream getOutputStream() throws IOException {
            ServletOutputStream original=super.getOutputStream();
            return new ServletOutputStream(){
                public boolean isReady(){return original.isReady();}
                public void setWriteListener(WriteListener listener){original.setWriteListener(listener);}
                public void write(int value) throws IOException {if(getStatus()>=400)errors.write(value);else original.write(value);}
                public void write(byte[] bytes,int offset,int length) throws IOException {if(getStatus()>=400)errors.write(bytes,offset,length);else original.write(bytes,offset,length);}
                public void flush() throws IOException {if(getStatus()<400)original.flush();}
            };
        }
        @Override public PrintWriter getWriter() throws IOException {if(writer==null)writer=new PrintWriter(new OutputStreamWriter(getOutputStream(),StandardCharsets.UTF_8));return writer;}
        void finishWriter(){if(writer!=null)writer.flush();}
        @Override public void flushBuffer() throws IOException {finishWriter();if(getStatus()<400)super.flushBuffer();}
        @Override public void resetBuffer(){errors.reset();super.resetBuffer();}
    }
}
