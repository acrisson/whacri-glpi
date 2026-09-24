package com.acrisson.miniglpi.dto;
import com.acrisson.miniglpi.model.Usuario;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.*;
import java.io.IOException;
public class TechnicianSummarySerializer extends JsonSerializer<Usuario> {
  @Override public void serialize(Usuario user, JsonGenerator json, SerializerProvider provider) throws IOException {
    json.writeStartObject(); json.writeNumberField("id",user.getId()); json.writeStringField("nome",user.getNome()); json.writeEndObject();
  }
}
