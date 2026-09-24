package com.acrisson.miniglpi.tenant;

/** Database selection is independent of the ORM's tenant entity and lasts for one request. */
public final class DatabaseScope implements AutoCloseable {
  public static final String CONTROL = "@control";
  private static final ThreadLocal<String> CURRENT = new ThreadLocal<>();
  private final String previous;
  private DatabaseScope(String slug) { previous = CURRENT.get(); CURRENT.set(slug); }
  public static DatabaseScope use(String slug) { return new DatabaseScope(slug); }
  public static String current() { return CURRENT.get(); }
  public void close() { if (previous == null) CURRENT.remove(); else CURRENT.set(previous); }
}
