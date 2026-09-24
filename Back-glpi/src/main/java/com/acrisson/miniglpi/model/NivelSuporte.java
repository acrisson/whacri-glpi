package com.acrisson.miniglpi.model;

public enum NivelSuporte {
    N1, N2, N3;

    public NivelSuporte proximo() {
        return switch (this) { case N1 -> N2; case N2 -> N3; case N3 -> null; };
    }

    public NivelSuporte anterior() {
        return switch (this) { case N1 -> null; case N2 -> N1; case N3 -> N2; };
    }
}
