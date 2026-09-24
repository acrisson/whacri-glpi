package com.acrisson.miniglpi.exception;
/** Only deliberate user-facing rules may use this type. Never wrap a technical message. */
public class BusinessException extends IllegalArgumentException {
    private final String field;
    public BusinessException(String message) { this(null,message); }
    public BusinessException(String field,String message) { super(message);this.field=field; }
    public String field(){return field;}
}
